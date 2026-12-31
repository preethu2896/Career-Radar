import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import {
  EXPECTED_PRIOR_RUN_ID,
  HISTORICAL_EVIDENCE_MONTH,
  HISTORICAL_PARTIAL_READS,
  HISTORICAL_PARTIAL_REQUEST_ID,
  RECOVERY_CLI_FLAG,
  runBoundedRecoveryPreflight,
  validateBillingBaseline,
  validateCrossMonthRecoveryEvidence,
  type BillingBaselineConfig,
  type RecoveryApprovalConfig,
  type RecoveryBudgetConfig,
  type UsageEvidenceSnapshot,
} from "../supabase/functions/_shared/day1RecoveryControl.ts";
import { RecoveryBudget } from "../supabase/functions/_shared/day1RecoveryAdapter.ts";
import {
  buildIncrementalBackupPayload,
  collectApprovedRecoveryBoards,
  createS3RecoveryR2Client,
  executeAsyncAtomicRecoveryTransition,
  runPostCommitPurgeAndVerify,
  validateRecoveryEntryPointReady,
} from "../supabase/functions/_shared/day1RecoveryLiveWiring.ts";

const TEST_TURSO_URL = "libsql://r6c-mock.turso.io";

function loadConfigs() {
  const approval = JSON.parse(
    readFileSync("catalogue/day1-recovery-approval.json", "utf8"),
  ) as RecoveryApprovalConfig;
  const budget = JSON.parse(
    readFileSync("catalogue/day1-recovery-budget.json", "utf8"),
  ) as RecoveryBudgetConfig;
  return { approval, budget };
}

function makeEnabledApproval(suffix = "0001"): RecoveryApprovalConfig {
  const { approval } = loadConfigs();
  return {
    ...approval,
    authorizationEnabled: true,
    authorizationId: `auth-r6c-test-${suffix}`,
    recoveryRunId: `day1-recovery-2027-01-02-${suffix}`,
  };
}

function makeDecHistoricalEvidence(): UsageEvidenceSnapshot {
  return {
    month: "2026-12",
    rowsRead: 8790,
    cap: 125_000_000,
    incomplete: true,
    partialEventCount: 1,
    partialEvents: [
      {
        requestId: HISTORICAL_PARTIAL_REQUEST_ID,
        action: "other",
        rowsRead: HISTORICAL_PARTIAL_READS,
        at: "2026-12-04T09:43:39.019+00:00",
      },
    ],
    truncated: false,
  };
}

function makeJanCurrentEvidence(rowsRead = 0): UsageEvidenceSnapshot {
  return {
    month: "2027-01",
    rowsRead,
    cap: 125_000_000,
    incomplete: false,
    partialEventCount: 0,
    partialEvents: [],
    truncated: false,
  };
}

function makeConfirmedJanBaseline(): BillingBaselineConfig {
  return {
    baselineMonth: "2027-01",
    baselineReads: 0,
    quotaResetConfirmed: true,
    dashboardObservedAt: "2027-01-01T01:00:00.000Z",
  };
}

function hranaOk(
  cols: string[],
  rows: Array<Array<string | number | null>>,
  rowsRead = 1,
  rowsWritten = 0,
) {
  return {
    type: "ok",
    response: {
      result: {
        cols: cols.map((name) => ({ name })),
        rows: rows.map((r) =>
          r.map((cell) =>
            cell == null
              ? { type: "null" }
              : typeof cell === "number"
                ? { type: Number.isInteger(cell) ? "integer" : "float", value: String(cell) }
                : { type: "text", value: String(cell) },
          ),
        ),
        rows_read: rowsRead,
        rows_written: rowsWritten,
      },
    },
  };
}

describe("Phase R6C — Cross-Month Evidence & Billing Baseline Validation", () => {
  it("validates 2026-12 historical partial evidence separately from 2027-01 current billing month", () => {
    expect(HISTORICAL_EVIDENCE_MONTH).toBe("2026-12");

    const cross = validateCrossMonthRecoveryEvidence({
      historicalEvidence: makeDecHistoricalEvidence(),
      historicalEvidenceMonth: "2026-12",
      currentUsageEvidence: makeJanCurrentEvidence(150),
      currentBillingMonth: "2027-01",
    });
    expect(cross).toEqual({
      ok: true,
      historicalReads: 8790,
      currentMonthReads: 150,
    });

    // Rejects missing 2027-01 evidence
    expect(() =>
      validateCrossMonthRecoveryEvidence({
        historicalEvidence: makeDecHistoricalEvidence(),
        historicalEvidenceMonth: "2026-12",
        currentBillingMonth: "2027-01",
      }),
    ).toThrow("MISSING_CURRENT_MONTH_USAGE_EVIDENCE");

    // Rejects unconfirmed quota reset without assuming Jan 1 already reset
    expect(() =>
      validateBillingBaseline(
        {
          baselineMonth: "2027-01",
          baselineReads: 0,
          quotaResetConfirmed: false,
          dashboardObservedAt: "2027-01-01T01:00:00.000Z",
        },
        "2027-01",
      ),
    ).toThrow("QUOTA_RESET_NOT_CONFIRMED");

    // Rejects December observation timestamp claiming January reset
    expect(() =>
      validateBillingBaseline(
        {
          baselineMonth: "2027-01",
          baselineReads: 0,
          quotaResetConfirmed: true,
          dashboardObservedAt: "2026-12-31T23:59:00.000Z",
        },
        "2027-01",
      ),
    ).toThrow("QUOTA_RESET_OBSERVATION_BEFORE_BILLING_MONTH");

    // Full cross-month preflight passes cleanly
    const { approval } = loadConfigs();
    const pf = runBoundedRecoveryPreflight({
      rowsRead: 162,
      rowsWritten: 0,
      measurementKnown: true,
      priorControl: {
        run_id: EXPECTED_PRIOR_RUN_ID,
        status: "aborted",
        kill_switch: 1,
      },
      sources: approval.approvedSources,
      usageEvidence: makeDecHistoricalEvidence(),
      historicalEvidenceMonth: "2026-12",
      currentUsageEvidence: makeJanCurrentEvidence(0),
      expectedMonth: "2027-01",
      billingBaseline: makeConfirmedJanBaseline(),
    });
    expect(pf).toEqual({ passed: true, preflightReads: 162 });
  });
});

describe("Phase R6C — Async Hrana Atomic Recovery Transition", () => {
  it("archives prior aborted row, keeps kill_switch=1, commits, and verifies read-back", async () => {
    const { budget } = loadConfigs();
    const approval = makeEnabledApproval("async-ok");
    const seenSql: string[] = [];

    const fetcher = (async (_url: any, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body ?? "{}"));
      const results = (payload.requests ?? []).map((req: any) => {
        if (req.type === "close") return { type: "ok", response: { type: "close" } };
        const sql: string = req.stmt?.sql ?? "";
        seenSql.push(sql);
        if (sql.includes("FROM catalogue_day1_control WHERE id=1")) {
          return hranaOk(
            ["id", "kill_switch", "run_id", "allowed_ids", "status", "log_json"],
            [[1, 1, EXPECTED_PRIOR_RUN_ID, "[]", "aborted", "{}"]],
          );
        }
        if (sql.includes("INSERT INTO catalogue_day1_control_archive")) {
          return hranaOk(["authorization_id"], [[approval.authorizationId]], 1, 1);
        }
        if (sql.includes("UPDATE catalogue_day1_control")) {
          return hranaOk(["run_id"], [[approval.recoveryRunId]], 1, 1);
        }
        if (sql.includes("FROM catalogue_day1_control_archive")) {
          return hranaOk(
            ["authorization_id", "recovery_run_id", "prior_run_id", "prior_kill_switch", "prior_status"],
            [[approval.authorizationId, approval.recoveryRunId, EXPECTED_PRIOR_RUN_ID, 1, "aborted"]],
          );
        }
        return hranaOk([], [], 1, 0);
      });
      return new Response(JSON.stringify({ baton: "b1", results }), { status: 200 });
    }) as typeof fetch;

    const res = await executeAsyncAtomicRecoveryTransition({
      url: TEST_TURSO_URL,
      writeToken: "mock-rw",
      approval,
      budget,
      fetcher,
      transitionedAt: "2027-01-02T10:00:00.000Z",
    });

    expect(res.status).toBe("archived_and_verified");
    expect(res.archived).toBe(true);
    expect(res.archiveVerified).toBe(true);
    expect(seenSql.some((s) => s.includes("BEGIN IMMEDIATE"))).toBe(true);
    expect(seenSql.some((s) => s.includes("kill_switch=1, status='recovery_prepared'"))).toBe(true);
  });

  it("returns ambiguous_commit without retrying when COMMIT drops transport", async () => {
    const { budget } = loadConfigs();
    const approval = makeEnabledApproval("async-ambig");
    let commitCalls = 0;

    const fetcher = (async (_url: any, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body ?? "{}"));
      const results = (payload.requests ?? []).map((req: any) => {
        if (req.type === "close") return { type: "ok", response: { type: "close" } };
        const sql: string = req.stmt?.sql ?? "";
        if (sql.includes("FROM catalogue_day1_control WHERE id=1")) {
          return hranaOk(
            ["id", "kill_switch", "run_id", "allowed_ids", "status", "log_json"],
            [[1, 1, EXPECTED_PRIOR_RUN_ID, "[]", "aborted", "{}"]],
          );
        }
        if (sql.includes("INSERT INTO catalogue_day1_control_archive")) {
          return hranaOk(["authorization_id"], [[approval.authorizationId]], 1, 1);
        }
        if (sql.includes("UPDATE catalogue_day1_control")) {
          return hranaOk(["run_id"], [[approval.recoveryRunId]], 1, 1);
        }
        if (/^COMMIT\b/i.test(sql)) {
          commitCalls++;
          throw new TypeError("NETWORK_DROP_COMMIT");
        }
        return hranaOk([], [], 1, 0);
      });
      return new Response(JSON.stringify({ baton: "b1", results }), { status: 200 });
    }) as typeof fetch;

    const res = await executeAsyncAtomicRecoveryTransition({
      url: TEST_TURSO_URL,
      writeToken: "mock-rw",
      approval,
      budget,
      fetcher,
    });

    expect(res.status).toBe("ambiguous_commit");
    if (res.status === "ambiguous_commit") {
      expect(res.needsManualVerification).toBe(true);
    }
    expect(commitCalls).toBe(1);
  });

  it("rejects transition and rolls back when kill_switch is OFF (0)", async () => {
    const { budget } = loadConfigs();
    const approval = makeEnabledApproval("async-kill-off");
    let rolledBack = false;

    const fetcher = (async (_url: any, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body ?? "{}"));
      const results = (payload.requests ?? []).map((req: any) => {
        if (req.type === "close") return { type: "ok", response: { type: "close" } };
        const sql: string = req.stmt?.sql ?? "";
        if (sql.includes("FROM catalogue_day1_control WHERE id=1")) {
          return hranaOk(
            ["id", "kill_switch", "run_id", "allowed_ids", "status", "log_json"],
            [[1, 0, EXPECTED_PRIOR_RUN_ID, "[]", "aborted", "{}"]],
          );
        }
        if (/^ROLLBACK\b/i.test(sql)) {
          rolledBack = true;
          return hranaOk([], [], 1, 0);
        }
        return hranaOk([], [], 1, 0);
      });
      return new Response(JSON.stringify({ baton: "b1", results }), { status: 200 });
    }) as typeof fetch;

    await expect(
      executeAsyncAtomicRecoveryTransition({
        url: TEST_TURSO_URL,
        writeToken: "mock-rw",
        approval,
        budget,
        fetcher,
      }),
    ).rejects.toThrow("PRIOR_KILL_SWITCH_NOT_ENABLED");
    expect(rolledBack).toBe(true);
  });
});

describe("Phase R6C — S3/R2 Client, Backup Builder, ATS Collector, Purge/Verify & Entrypoint Gate", () => {
  it("enforces IfNoneMatch: '*', rejects overwrite, verifies read-back & CAS promotion, and builds valid gzip backup", async () => {
    const store = new Map<string, { body: Uint8Array; metadata: Record<string, string> }>();
    let failCopy = false;

    class PutObjectCommand { constructor(public input: any) {} }
    class GetObjectCommand { constructor(public input: any) {} }
    class HeadObjectCommand { constructor(public input: any) {} }
    class CopyObjectCommand { constructor(public input: any) {} }

    const s3 = {
      send: async (cmd: any) => {
        if (cmd instanceof PutObjectCommand) {
          if (cmd.input.IfNoneMatch === "*" && store.has(cmd.input.Key)) {
            throw Object.assign(new Error("PreconditionFailed"), { name: "PreconditionFailed" });
          }
          store.set(cmd.input.Key, {
            body: new Uint8Array(cmd.input.Body),
            metadata: { ...cmd.input.Metadata },
          });
          return { ETag: '"etag-1"' };
        }
        if (cmd instanceof GetObjectCommand) {
          const item = store.get(cmd.input.Key);
          if (!item) throw Object.assign(new Error("NoSuchKey"), { name: "NoSuchKey" });
          return { Body: { transformToByteArray: async () => new Uint8Array(item.body) } };
        }
        if (cmd instanceof HeadObjectCommand) {
          const item = store.get(cmd.input.Key);
          if (!item) throw Object.assign(new Error("NotFound"), { name: "NotFound" });
          return { Metadata: item.metadata, ContentLength: item.body.byteLength };
        }
        if (cmd instanceof CopyObjectCommand) {
          if (failCopy) throw new Error("NETWORK_ERROR");
          const srcKey = String(cmd.input.CopySource).replace(/^test-bucket\//, "");
          const src = store.get(srcKey);
          if (!src) throw new Error("SOURCE_MISSING");
          store.set(cmd.input.Key, { body: new Uint8Array(src.body), metadata: { ...src.metadata } });
          return {};
        }
        throw new Error("UNKNOWN_CMD");
      },
    };

    const r2 = createS3RecoveryR2Client({
      bucket: "test-bucket",
      s3,
      commands: { PutObjectCommand, GetObjectCommand, HeadObjectCommand, CopyObjectCommand },
    });

    const backup = await buildIncrementalBackupPayload({
      recoveryRunId: "day1-recovery-2027-01-02-r2",
      generation: "gen-r6c-1",
      eligibleIds: ["b", "a"],
      day: "2027-01-02",
      compress: (raw) => new Uint8Array(gzipSync(raw)),
    });
    const decoded = gunzipSync(backup.bytes).toString("utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(decoded[0].version).toBe(1);
    expect(decoded[0].eligibleCount).toBe(2);
    expect(decoded.slice(1).map((r: any) => r.id)).toEqual(["a", "b"]);
    expect(backup.sha256).toBe(createHash("sha256").update(backup.bytes).digest("hex"));

    await r2.putImmutable({
      key: backup.stagingKey,
      body: backup.bytes,
      contentType: "application/gzip",
      sha256: backup.sha256,
    });
    // Duplicate immutable put rejected
    await expect(
      r2.putImmutable({
        key: backup.stagingKey,
        body: backup.bytes,
        contentType: "application/gzip",
        sha256: backup.sha256,
      }),
    ).rejects.toThrow("PreconditionFailed");

    // Promote succeeds
    expect(
      await r2.promoteCopy({
        sourceKey: backup.stagingKey,
        targetKey: backup.targetKey,
        expectedSha256: backup.sha256,
      }),
    ).toEqual({ status: "promoted" });

    // Promote conflict with different hash fails closed
    expect(
      await r2.promoteCopy({
        sourceKey: backup.stagingKey,
        targetKey: backup.targetKey,
        expectedSha256: "f".repeat(64),
      }),
    ).toEqual({ status: "failed", error: "PROMOTION_TARGET_ALREADY_EXISTS" });

    // Transport error on new target returns ambiguous
    failCopy = true;
    expect(
      await r2.promoteCopy({
        sourceKey: backup.stagingKey,
        targetKey: "hot-daily/2027-01-03/catalogue.jsonl.gz",
        expectedSha256: backup.sha256,
      }),
    ).toEqual({ status: "ambiguous", error: "AMBIGUOUS_PROMOTION" });
  });

  it("collects approved ATS boards with 20..100 full-board coverage and strips protected URLs from summary", async () => {
    const { approval } = loadConfigs();
    const sources = [
      { id: approval.approvedSources[0]!.id, company_name: "Meesho", provider: "LEVER" as const, board_slug: "meesho", api_region: "US" as const, company_id: "c1", official_url: "https://jobs.lever.co/meesho", scope: "WORLDWIDE" as const },
      { id: approval.approvedSources[1]!.id, company_name: "InMobi", provider: "GREENHOUSE" as const, board_slug: "inmobi", api_region: "US" as const, company_id: "c2", official_url: "https://boards.greenhouse.io/inmobi", scope: "WORLDWIDE" as const },
      { id: approval.approvedSources[2]!.id, company_name: "Sarvam AI", provider: "ASHBY" as const, board_slug: "sarvam", api_region: "US" as const, company_id: "c3", official_url: "https://jobs.ashbyhq.com/sarvam", scope: "WORLDWIDE" as const },
    ];

    const makeMockAtsFetcher = (count: number): typeof fetch =>
      (async (url: any) => {
        const u = String(url);
        if (u.includes("lever.co")) {
          const jobs = Array.from({ length: count }, (_, i) => ({
            id: `lv-${i}`,
            text: `Backend Engineer ${i}`,
            categories: { location: "Bengaluru" },
            descriptionPlain: "Build distributed services with TypeScript and Postgres.",
            hostedUrl: `https://jobs.lever.co/meesho/lv-${i}`,
            applyUrl: `https://jobs.lever.co/meesho/lv-${i}/apply`,
            createdAt: Date.parse("2027-01-01T00:00:00Z"),
          }));
          return new Response(JSON.stringify(jobs), { status: 200 });
        }
        if (u.includes("greenhouse.io")) {
          const jobs = Array.from({ length: count }, (_, i) => ({
            id: 1000 + i,
            internal_job_id: 2000 + i,
            title: `Data Engineer ${i}`,
            location: { name: "Bengaluru" },
            content: "<p>SQL and Python pipelines.</p>",
            absolute_url: `https://boards.greenhouse.io/inmobi/jobs/${1000 + i}`,
            updated_at: "2027-01-01T00:00:00Z",
          }));
          return new Response(JSON.stringify({ jobs }), { status: 200 });
        }
        const jobs = Array.from({ length: count }, (_, i) => ({
          id: `as-${i}`,
          isListed: true,
          title: `ML Engineer ${i}`,
          location: "Bengaluru",
          descriptionPlain: "Train speech models.",
          jobUrl: `https://jobs.ashbyhq.com/sarvam/as-${i}`,
          applyUrl: `https://jobs.ashbyhq.com/sarvam/as-${i}/apply`,
          publishedAt: "2027-01-01T00:00:00Z",
        }));
        return new Response(JSON.stringify({ jobs }), { status: 200 });
      }) as typeof fetch;

    const ok = await collectApprovedRecoveryBoards({
      sources,
      approvedSources: approval.approvedSources,
      fetcher: makeMockAtsFetcher(22),
      checkedAt: "2027-01-02T10:00:00.000Z",
    });
    expect(ok.summary.map((s) => s.fetched)).toEqual([22, 22, 22]);
    expect(JSON.stringify(ok.summary)).not.toContain("apply");

    // Rejects under-covered board (< 20 jobs)
    await expect(
      collectApprovedRecoveryBoards({
        sources,
        approvedSources: approval.approvedSources,
        fetcher: makeMockAtsFetcher(5),
        checkedAt: "2027-01-02T10:00:00.000Z",
      }),
    ).rejects.toThrow("FULL_BOARD_COVERAGE_REJECTED");
  });

  it("verifies post-commit purge outbox, public read-back count, and blocks protected link leakage", async () => {
    const { budget } = loadConfigs();
    const rb = new RecoveryBudget(budget);
    const mockDb = {
      execute: vi.fn(async (stmt: any) => {
        const sql = typeof stmt === "string" ? stmt : String(stmt?.sql ?? "");
        if (sql.includes("FROM public_purge_outbox")) {
          return { rows: [{ id: "purge-1", attempts: 0, alerted: 0 }] };
        }
        return { rows: [] };
      }),
    };

    const okFetcher = (async (url: any) => {
      if (String(url).includes("purge")) {
        return new Response(
          JSON.stringify({ prewarm: { measurementKnown: true, knownRowsRead: 42, ready: true } }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          total: 66,
          rows: [{ id: "j1", application_url: null, source_url: null }],
        }),
        { status: 200, headers: { "x-catalogue-rows-read": "12" } },
      );
    }) as typeof fetch;

    const res = await runPostCommitPurgeAndVerify({
      db: mockDb,
      purgeUrl: "https://mock.local/api/catalogue-purge",
      purgeSecret: "mock-secret",
      publicCatalogueUrl: "https://mock.local/api/catalogue?action=jobs",
      expectedEligibleTotal: 66,
      budget: rb,
      env: {},
      fetcher: okFetcher,
    });
    expect(res).toEqual({
      purged: true,
      publicTotal: 66,
      protectedLinksLeaked: false,
      warmupRowsRead: 42,
      readBackRowsRead: 12,
    });

    // Protected link leak fails closed
    const leakFetcher = (async (url: any) => {
      if (String(url).includes("purge")) {
        return new Response(
          JSON.stringify({ prewarm: { measurementKnown: true, knownRowsRead: 10, ready: true } }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          total: 66,
          rows: [{ id: "j1", application_url: "https://secret.invalid/apply" }],
        }),
        { status: 200, headers: { "x-catalogue-rows-read": "5" } },
      );
    }) as typeof fetch;

    await expect(
      runPostCommitPurgeAndVerify({
        db: mockDb,
        purgeUrl: "https://mock.local/api/catalogue-purge",
        purgeSecret: "mock-secret",
        publicCatalogueUrl: "https://mock.local/api/catalogue?action=jobs",
        expectedEligibleTotal: 66,
        budget: new RecoveryBudget(budget),
        env: {},
        fetcher: leakFetcher,
      }),
    ).rejects.toThrow("PROTECTED_LINK_LEAKED");
  });

  it("keeps live execution entrypoint gated fail-closed even when approval & baseline are valid", () => {
    const { approval, budget } = loadConfigs();
    expect(approval.authorizationEnabled).toBe(false);

    expect(() =>
      validateRecoveryEntryPointReady({
        argv: [RECOVERY_CLI_FLAG],
        approval: makeEnabledApproval("gate"),
        budget,
        billingBaseline: makeConfirmedJanBaseline(),
        currentBillingMonth: "2027-01",
      }),
    ).toThrow("LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A");

    expect(() =>
      validateRecoveryEntryPointReady({
        argv: [],
        approval: makeEnabledApproval("gate"),
        budget,
        billingBaseline: makeConfirmedJanBaseline(),
        currentBillingMonth: "2027-01",
      }),
    ).toThrow("EXPLICIT_RECOVERY_FLAG_REQUIRED");
  });
});
