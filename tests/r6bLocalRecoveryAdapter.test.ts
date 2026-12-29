import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  EXPECTED_PRIOR_RUN_ID,
  HISTORICAL_PARTIAL_READS,
  HISTORICAL_PARTIAL_REQUEST_ID,
  RECOVERY_CLI_FLAG,
  type RecoveryApprovalConfig,
  type RecoveryBudgetConfig,
  type UsageEvidenceSnapshot,
} from "../supabase/functions/_shared/day1RecoveryControl.ts";
import {
  RecoveryBudget,
  computeMembershipHash,
  createDay1RecoveryAdapter,
  executeBoundedReadOnlyPipeline,
  fetchSupabaseUsageEvidence,
  isStrictNonNegativeSafeInt,
  parseAndVerifyPublicCatalogueSnapshot,
  recordSupabaseRecoveryUsage,
  type RecoveryR2Client,
} from "../supabase/functions/_shared/day1RecoveryAdapter.ts";
import { runDay1RecoveryFlow } from "../supabase/functions/_shared/day1RecoveryRunner.ts";
import { type IncomingBoard } from "../supabase/functions/_shared/day1Eligibility.ts";

const NOW_ISO = "2027-01-02T10:00:00.000Z";
const MONTH = "2026-12";
const TEST_TURSO_URL = "libsql://r6b-local-mock.turso.io";
const TEST_SUPABASE_URL = "https://r6b-local-mock.supabase.co";

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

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
    authorizationId: `auth-r6b-local-${suffix}`,
    recoveryRunId: `day1-recovery-2027-01-02-${suffix}`,
  };
}

function makeControlDb(
  prior: { run_id?: string; status?: string; kill_switch?: number } = {},
) {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE catalogue_day1_control(
      id INTEGER PRIMARY KEY CHECK(id=1),
      kill_switch INTEGER NOT NULL,
      run_id TEXT NOT NULL,
      allowed_ids TEXT NOT NULL,
      status TEXT NOT NULL,
      log_json TEXT NOT NULL
    );
  `);
  db.prepare(
    "INSERT INTO catalogue_day1_control(id, kill_switch, run_id, allowed_ids, status, log_json) VALUES(1, ?, ?, '[]', ?, ?)",
  ).run(
    prior.kill_switch ?? 1,
    prior.run_id ?? EXPECTED_PRIOR_RUN_ID,
    prior.status ?? "aborted",
    JSON.stringify({ aborted: true, errors: ["UNKNOWN_USAGE_HARD_STOP"] }),
  );
  return db;
}

function makeIncomingBoards(
  approval: RecoveryApprovalConfig,
  countPerSource = 25,
  checkedAt = NOW_ISO,
): IncomingBoard[] {
  return approval.approvedSources.map((src, sIdx) => ({
    sourceId: src.id,
    checkedAt,
    complete: true,
    jobs: Array.from({ length: countPerSource }, (_, jIdx) => ({
      id: `${src.id}:j-${jIdx + 1}`,
      sourceJobId: `s${sIdx}-job-${jIdx + 1}`,
    })),
  }));
}

function makeHealthyEvidence(month = MONTH): UsageEvidenceSnapshot {
  return {
    month,
    rowsRead: 8695,
    cap: 125_000_000,
    incomplete: true,
    partialEventCount: 1,
    partialEvents: [
      {
        requestId: HISTORICAL_PARTIAL_REQUEST_ID,
        action: "other",
        rowsRead: HISTORICAL_PARTIAL_READS,
        at: "2026-12-04T09:43:39.019Z",
      },
    ],
    truncated: false,
  };
}

function hranaOk(
  cols: string[],
  rows: Array<Array<string | number | null>>,
  rowsRead: number | string | null = 1,
  rowsWritten: number | string | null = 0,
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

function makeMockTursoFetcher(
  approval: RecoveryApprovalConfig,
  opts: {
    preflightReads?: number[];
    preflightWritten?: number;
    preflightCounterOverride?: unknown;
    generation?: string;
    membershipHash?: string;
    cursorSecret?: string;
    commitBehavior?: "ok" | "network_drop" | "sql_fail";
    rollbackBehavior?: "ok" | "fail";
    onSql?: (sql: string, auth: string) => void;
    onControlUpdate?: (sql: string, args: any[]) => void;
  } = {},
): typeof fetch {
  const gen = opts.generation ?? "93573a7c-0a9f-452e-8d89-a30e6f28ec68";
  const memHash =
    opts.membershipHash ??
    "3f52b02b6af99b1c72a37a45c8a2b5511c2f78216e94dad9986a28f11217924a";
  const reads = opts.preflightReads ?? [1, 139, 14, 6, 1];
  const written = opts.preflightWritten ?? 0;

  return (async (_input: any, init?: RequestInit) => {
    const auth = String((init?.headers as Record<string, string>)?.authorization ?? "");
    const payload = JSON.parse(String(init?.body ?? "{}"));
    const reqs: any[] = payload.requests ?? [];
    const results: any[] = [];

    for (const req of reqs) {
      if (req.type === "close") {
        results.push({ type: "ok", response: { type: "close" } });
        continue;
      }
      const sql: string = req.stmt?.sql ?? "";
      const args: any[] = (req.stmt?.args ?? []).map((a: any) =>
        a.type === "null" ? null : a.value,
      );
      opts.onSql?.(sql, auth);

      if (sql.includes("FROM catalogue_day1_control WHERE id=1")) {
        results.push(
          hranaOk(
            ["id", "kill_switch", "run_id", "status"],
            [[1, 1, EXPECTED_PRIOR_RUN_ID, "aborted"]],
            opts.preflightCounterOverride !== undefined
              ? (opts.preflightCounterOverride as any)
              : reads[0]!,
            written,
          ),
        );
      } else if (sql.includes("FROM sqlite_master")) {
        results.push(
          hranaOk(
            ["name"],
            [["public_jobs"], ["public_catalogue_state"]],
            reads[1]!,
            written,
          ),
        );
      } else if (sql.includes("FROM catalogue_meta")) {
        results.push(
          hranaOk(
            ["key", "value"],
            [
              ["public_origin", "production"],
              ["public_generation", gen],
              ["public_membership_hash", memHash],
              ["public_set_count", "490"],
              ["import_state", "ready"],
              ["worker_last_run", "2026-11-25T10:40:05.498Z"],
            ],
            reads[2]!,
            written,
          ),
        );
      } else if (sql.includes("FROM catalogue_sources s")) {
        results.push(
          hranaOk(
            ["id", "name", "provider", "enabled", "snapshot_count", "last_error"],
            approval.approvedSources.map((s) => [s.id, s.name, s.provider, 1, 50, null]),
            reads[3]!,
            written,
          ),
        );
      } else if (sql.includes("FROM public_catalogue_state")) {
        const manifest = JSON.stringify({
          generation: gen,
          jobCount: 21,
          companyCount: 1,
          cursorSecret: opts.cursorSecret ?? "SUPER_SECRET_NEVER_LEAK",
        });
        results.push(hranaOk(["manifest"], [[manifest]], reads[4]!, written));
      } else if (/^BEGIN IMMEDIATE\b/i.test(sql)) {
        results.push(hranaOk([], [], 1, 0));
      } else if (/^COMMIT\b/i.test(sql)) {
        if (opts.commitBehavior === "network_drop") {
          throw new TypeError("MOCK_NETWORK_DROP_DURING_COMMIT");
        }
        if (opts.commitBehavior === "sql_fail") {
          results.push({ type: "error", error: { code: "SQLITE_BUSY" } });
        } else {
          results.push(hranaOk([], [], 1, 1));
        }
      } else if (/^ROLLBACK\b/i.test(sql)) {
        if (opts.rollbackBehavior === "fail") {
          throw new Error("MOCK_ROLLBACK_DROPPED");
        }
        results.push(hranaOk([], [], 1, 0));
      } else if (/UPDATE catalogue_day1_control\b/i.test(sql)) {
        opts.onControlUpdate?.(sql, args);
        results.push(hranaOk([], [], 1, 1));
      } else {
        results.push(hranaOk([], [], 10, 20));
      }
    }

    return new Response(
      JSON.stringify({ baton: "mock-baton-1", results }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
}

function makeMockSupabaseFetcher(opts: {
  evidenceResponse?: any;
  evidenceStatus?: number;
  recordResponse?: any;
  recordStatus?: number;
  onCall?: (url: string, body: any) => void;
} = {}): typeof fetch {
  return (async (input: any, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    opts.onCall?.(url, body);

    if (url.includes("get_catalogue_usage_evidence")) {
      const status = opts.evidenceStatus ?? 200;
      if (typeof opts.evidenceResponse === "string") {
        return new Response(opts.evidenceResponse, { status });
      }
      return new Response(
        JSON.stringify(opts.evidenceResponse ?? makeHealthyEvidence()),
        { status, headers: { "content-type": "application/json" } },
      );
    }
    if (url.includes("record_catalogue_usage")) {
      const status = opts.recordStatus ?? 200;
      return new Response(
        JSON.stringify(
          opts.recordResponse ?? {
            duplicate: false,
            incomplete: !!body.p_partial,
            rowsRead: Number(body.p_rows_read ?? 0) + 8695,
          },
        ),
        { status, headers: { "content-type": "application/json" } },
      );
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

function makeMockR2(opts: {
  corruptReadBack?: boolean;
  missingReadBack?: boolean;
  promoteMode?: "ok" | "ambiguous" | "failed" | "throw" | "bad_head";
} = {}): { client: RecoveryR2Client; store: Map<string, { body: Uint8Array; sha256: string }> } {
  const store = new Map<string, { body: Uint8Array; sha256: string }>();
  const client: RecoveryR2Client = {
    putImmutable: async ({ key, body, sha256: hash }) => {
      if (store.has(key)) throw Error("R2_PRECONDITION_EXISTS");
      store.set(key, { body: new Uint8Array(body), sha256: hash });
      return { etag: `"${hash.slice(0, 16)}"` };
    },
    getObject: async (key) => {
      if (opts.missingReadBack) return null;
      const entry = store.get(key);
      if (!entry) return null;
      const copy = new Uint8Array(entry.body);
      if (opts.corruptReadBack && copy.length > 0) copy[0] = copy[0]! ^ 0xff;
      return copy;
    },
    headObject: async (key) => {
      const entry = store.get(key);
      if (!entry) return null;
      if (opts.promoteMode === "bad_head") {
        return { sha256: "0".repeat(64), size: entry.body.byteLength };
      }
      return { sha256: entry.sha256, size: entry.body.byteLength };
    },
    promoteCopy: async ({ sourceKey, targetKey, expectedSha256 }) => {
      if (opts.promoteMode === "throw") throw Error("NETWORK_TIMEOUT_PROMOTE");
      if (opts.promoteMode === "ambiguous") return { status: "ambiguous", error: "PROMOTE_AMBIGUOUS" };
      if (opts.promoteMode === "failed") return { status: "failed", error: "PROMOTE_DENIED" };
      const src = store.get(sourceKey);
      if (!src || src.sha256 !== expectedSha256) return { status: "failed", error: "SOURCE_MISSING" };
      if (store.has(targetKey)) return { status: "failed", error: "TARGET_EXISTS" };
      store.set(targetKey, { body: new Uint8Array(src.body), sha256: src.sha256 });
      return { status: "promoted" };
    },
  };
  return { client, store };
}

describe("R6B-LOCAL — Portable Recovery Adapter & Safety Boundaries", () => {
  it("preserves disabled repo approval default and LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A guard", () => {
    const { approval } = loadConfigs();
    expect(approval.authorizationEnabled).toBe(false);
    expect(approval.scheduleApproved).toBe(false);
    expect(approval.day2Approved).toBe(false);

    const script = readFileSync("scripts/day1-manual.mts", "utf8");
    expect(script).toContain("LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A");
    expect(script).toContain("createDay1RecoveryAdapter");
  });

  it("completes full isolated happy path with preflight, archive verification, pre-COMMIT check, R2 read-back/CAS promote, and Supabase day1_manual recording", async () => {
    const { budget } = loadConfigs();
    const approval = makeEnabledApproval("happy");
    const db = makeControlDb();
    const boards = makeIncomingBoards(approval, 25);
    const controlUpdates: string[] = [];
    const tursoAuths: string[] = [];
    const supabaseCalls: Array<{ url: string; body: any }> = [];
    const { client: r2, store } = makeMockR2();

    const adapter = createDay1RecoveryAdapter({
      argv: [RECOVERY_CLI_FLAG],
      approval,
      budget,
      controlDb: db,
      expectedMonth: MONTH,
      now: () => NOW_ISO,
      turso: {
        url: TEST_TURSO_URL,
        readToken: "mock-ro-token",
        writeToken: "mock-rw-token",
        fetcher: makeMockTursoFetcher(approval, {
          onSql: (_sql, auth) => tursoAuths.push(auth),
          onControlUpdate: (sql) => controlUpdates.push(sql),
        }),
      },
      supabase: {
        url: TEST_SUPABASE_URL,
        serviceKey: "mock-service-key",
        baselineMonth: MONTH,
        baselineReads: 0,
        fetcher: makeMockSupabaseFetcher({
          onCall: (url, body) => supabaseCalls.push({ url, body }),
        }),
      },
      r2,
      existingJobs: [],
      incomingBoards: boards,
      buildBackupBytes: async ({ recoveryRunId, generation, eligibleIds }) => ({
        bytes: gzipSync(Buffer.from(JSON.stringify({ recoveryRunId, generation, count: eligibleIds.length }))),
        stagingKey: `staging-runs/${recoveryRunId}/catalogue.jsonl.gz`,
        targetKey: `hot-daily/2027-01-02/catalogue.jsonl.gz`,
      }),
      runImportStatements: async ({ tx, budget: rb, boards: srcBoards, expectedEligibleIds }) => {
        rb.phase = srcBoards[0]!.sourceId;
        await tx.batch([
          { sql: "INSERT INTO public_jobs(id) VALUES(?)", args: [expectedEligibleIds[0]] },
        ]);
        return {
          actualEligibleIds: expectedEligibleIds,
          actualJobsForFreshness: expectedEligibleIds.map((id) => ({
            id,
            lastCheckedAt: NOW_ISO,
          })),
          newGeneration: "gen-r6b-happy",
          actualMembershipHash: await computeMembershipHash(expectedEligibleIds),
        };
      },
    });

    const result = await runDay1RecoveryFlow(adapter.deps);
    await adapter.close();

    expect(result.status).toBe("completed_awaiting_confirmation");
    expect(result.archived).toBe(true);
    expect(result.archiveVerified).toBe(true);
    expect(result.committed).toBe(true);
    expect(result.published).toBe(true);
    expect(result.needsManualVerification).toBe(false);
    expect(result.retried).toBe(false);
    expect(result.killSwitch).toBe(true);
    expect(result.scheduleInstalled).toBe(false);
    expect(result.day2Approved).toBe(false);
    expect(result.usageMeasurement).toBe("complete");

    // Preflight used ONLY read token, never write token.
    expect(tursoAuths[0]).toBe("Bearer mock-ro-token");
    expect(tursoAuths.some((a) => a === "Bearer mock-rw-token")).toBe(true);

    // cursorSecret strictly redacted.
    const pf = adapter.getLastPreflight()!;
    expect(pf.snapshot.cursorSecretRedacted).toBe(true);
    expect(JSON.stringify(pf)).not.toContain("SUPER_SECRET_NEVER_LEAK");

    // Immutable backup + promoted daily key both verified.
    expect(store.has(`staging-runs/${approval.recoveryRunId}/catalogue.jsonl.gz`)).toBe(true);
    expect(store.has("hot-daily/2027-01-02/catalogue.jsonl.gz")).toBe(true);
    expect(adapter.getLastBackupVerification()?.outcome.status).toBe("published");

    // Supabase usage RPC called with action=day1_manual and partial=false.
    const recCall = supabaseCalls.find((c) => c.url.includes("record_catalogue_usage"));
    expect(recCall?.body.p_action).toBe("day1_manual");
    expect(recCall?.body.p_partial).toBe(false);

    // Control update keeps kill_switch=1.
    expect(controlUpdates.some((s) => s.includes("kill_switch=1") && s.includes("awaiting_first_run_confirmation"))).toBe(true);

    // Replay with same authorization fails closed without mutating archive.
    const replay = await runDay1RecoveryFlow(adapter.deps);
    expect(replay.status).toBe("aborted");
    expect(replay.committed).toBe(false);

    // Append-only triggers block UPDATE and DELETE on archive.
    expect(() =>
      db.exec("UPDATE catalogue_day1_control_archive SET prior_status = 'ok'"),
    ).toThrow("CONTROL_ARCHIVE_APPEND_ONLY");
    expect(() =>
      db.exec("DELETE FROM catalogue_day1_control_archive"),
    ).toThrow("CONTROL_ARCHIVE_APPEND_ONLY");

    db.close();
  });

  it("enforces strict non-negative safe-int counters and rejects all invalid shapes", async () => {
    expect(isStrictNonNegativeSafeInt(0)).toBe(true);
    expect(isStrictNonNegativeSafeInt("42")).toBe(true);
    for (const bad of [null, undefined, "", " ", "-1", -1, 1.5, NaN, Infinity, true, false, "12a", Number.MAX_SAFE_INTEGER + 1]) {
      expect(isStrictNonNegativeSafeInt(bad)).toBe(false);
    }

    const { approval } = loadConfigs();
    // Non-SELECT rejected
    await expect(
      executeBoundedReadOnlyPipeline({
        url: TEST_TURSO_URL,
        readToken: "ro",
        statements: [{ sql: "DELETE FROM public_jobs" }],
        fetcher: makeMockTursoFetcher(approval),
      }),
    ).rejects.toThrow("PREFLIGHT_NON_SELECT_FORBIDDEN");

    // Protected URL column rejected
    await expect(
      executeBoundedReadOnlyPipeline({
        url: TEST_TURSO_URL,
        readToken: "ro",
        statements: [{ sql: "SELECT application_url FROM catalogue_jobs LIMIT 1" }],
        fetcher: makeMockTursoFetcher(approval),
      }),
    ).rejects.toThrow("PREFLIGHT_PROTECTED_URL_FORBIDDEN");

    // Over-ceiling read count rejected
    await expect(
      executeBoundedReadOnlyPipeline({
        url: TEST_TURSO_URL,
        readToken: "ro",
        statements: [{ sql: "SELECT id FROM catalogue_day1_control WHERE id=1" }],
        maxReads: 100,
        fetcher: makeMockTursoFetcher(approval, { preflightReads: [100, 0, 0, 0, 0] }),
      }),
    ).rejects.toThrow("PREFLIGHT_READ_CEILING_EXCEEDED");

    // Writes > 0 rejected
    await expect(
      executeBoundedReadOnlyPipeline({
        url: TEST_TURSO_URL,
        readToken: "ro",
        statements: [{ sql: "SELECT id FROM catalogue_day1_control WHERE id=1" }],
        fetcher: makeMockTursoFetcher(approval, { preflightWritten: 1 }),
      }),
    ).rejects.toThrow("PREFLIGHT_WRITES_FORBIDDEN");

    // Missing/null counter rejected (never treated as zero!)
    await expect(
      executeBoundedReadOnlyPipeline({
        url: TEST_TURSO_URL,
        readToken: "ro",
        statements: [{ sql: "SELECT id FROM catalogue_day1_control WHERE id=1" }],
        fetcher: makeMockTursoFetcher(approval, { preflightCounterOverride: null }),
      }),
    ).rejects.toThrow("PREFLIGHT_USAGE_UNKNOWN");
  });

  it("enforces public snapshot generation, membership hash, cap, and cursorSecret redaction", () => {
    const baseMeta = [
      { key: "public_generation", value: "gen-1" },
      { key: "public_membership_hash", value: "hash-1" },
      { key: "public_set_count", value: "10" },
    ];
    const ok = parseAndVerifyPublicCatalogueSnapshot({
      metaRows: baseMeta,
      stateManifestJson: JSON.stringify({ generation: "gen-1", jobCount: 21, companyCount: 1, cursorSecret: "xyz" }),
      tableNames: ["public_jobs", "public_catalogue_state"],
      expectedGeneration: "gen-1",
      expectedMembershipHash: "hash-1",
    });
    expect(ok.cursorSecretRedacted).toBe(true);
    expect(ok.jobCount).toBe(21);
    expect(JSON.stringify(ok)).not.toContain("xyz");

    expect(() =>
      parseAndVerifyPublicCatalogueSnapshot({
        metaRows: baseMeta,
        stateManifestJson: JSON.stringify({ generation: "gen-WRONG", jobCount: 21 }),
        tableNames: ["public_jobs", "public_catalogue_state"],
      }),
    ).toThrow("PUBLIC_GENERATION_MISMATCH");

    expect(() =>
      parseAndVerifyPublicCatalogueSnapshot({
        metaRows: baseMeta,
        stateManifestJson: JSON.stringify({ generation: "gen-1", jobCount: 5001 }),
        tableNames: ["public_jobs", "public_catalogue_state"],
      }),
    ).toThrow("ELIGIBLE_LAUNCH_CAP_EXCEEDED");

    expect(() =>
      parseAndVerifyPublicCatalogueSnapshot({
        metaRows: baseMeta,
        stateManifestJson: JSON.stringify({ generation: "gen-1", jobCount: 21 }),
        tableNames: ["public_jobs", "public_catalogue_state"],
        expectedMembershipHash: "hash-DIFFERENT",
      }),
    ).toThrow("PUBLIC_MEMBERSHIP_HASH_MISMATCH");
  });

  it("rejects malformed, truncated, or null-month Supabase usage evidence and refuses zero coercion for unknown usage", async () => {
    const baseCfg = {
      url: TEST_SUPABASE_URL,
      serviceKey: "mock-key",
      baselineMonth: MONTH,
      baselineReads: 0,
    };

    // 202612120001 quirk: malformed p_month returns null month/rowsRead
    await expect(
      fetchSupabaseUsageEvidence({
        config: {
          ...baseCfg,
          fetcher: makeMockSupabaseFetcher({
            evidenceResponse: { month: null, rowsRead: null, cap: 125_000_000, incomplete: false, partialEventCount: 0, partialEvents: [], truncated: false },
          }),
        },
        expectedMonth: MONTH,
      }),
    ).rejects.toThrow("USAGE_EVIDENCE_MONTH_MISMATCH");

    // Truncated evidence rejected
    await expect(
      fetchSupabaseUsageEvidence({
        config: {
          ...baseCfg,
          fetcher: makeMockSupabaseFetcher({
            evidenceResponse: { ...makeHealthyEvidence(), truncated: true },
          }),
        },
        expectedMonth: MONTH,
      }),
    ).rejects.toThrow("USAGE_EVIDENCE_TRUNCATED");

    // HTTP failure rejected
    await expect(
      fetchSupabaseUsageEvidence({
        config: { ...baseCfg, fetcher: makeMockSupabaseFetcher({ evidenceStatus: 503 }) },
        expectedMonth: MONTH,
      }),
    ).rejects.toThrow("USAGE_EVIDENCE_HTTP_503");

    // Malformed JSON rejected
    await expect(
      fetchSupabaseUsageEvidence({
        config: { ...baseCfg, fetcher: makeMockSupabaseFetcher({ evidenceResponse: "{bad" }) },
        expectedMonth: MONTH,
      }),
    ).rejects.toThrow("USAGE_EVIDENCE_MALFORMED_JSON");

    // Completely unknown usage is NEVER coerced to 0
    let called = false;
    const unknownRes = await recordSupabaseRecoveryUsage({
      config: {
        ...baseCfg,
        fetcher: makeMockSupabaseFetcher({ onCall: () => { called = true; } }),
      },
      event: {
        requestId: "day1-recovery-unknown-1",
        at: NOW_ISO,
        rowsRead: null,
        measurement: "unknown",
      },
    });
    expect(unknownRes).toEqual({ recorded: false, reason: "UNKNOWN_USAGE_NOT_COERCED_TO_ZERO" });
    expect(called).toBe(false);
  });

  it("enforces proposed January recovery budget ceilings and 30R/40W emergency reserve", () => {
    const { budget } = loadConfigs();
    const rb = new RecoveryBudget(budget);
    rb.phase = "shared";
    expect(() => rb.reserve(1970, 460)).not.toThrow();
    expect(() => rb.charge(1970, 460)).not.toThrow();
    expect(() => rb.reserve(1, 0)).toThrow("RECOVERY_BUDGET_RESERVATION_EXCEEDED");
    // Remaining 30R / 40W emergency reserve can be charged truthfully, but 31R breaches ceiling.
    rb.stopped = false;
    expect(() => rb.charge(30, 40)).not.toThrow();
    expect(() => rb.charge(1, 0)).toThrow("RECOVERY_BUDGET_CEILING_BREACHED");

    const rb2 = new RecoveryBudget(budget);
    rb2.phase = "unapproved-source";
    expect(() => rb2.reserve(1, 1)).toThrow("UNAPPROVED_SOURCE");
  });

  it("handles pre-COMMIT eligibility mismatch, ambiguous COMMIT, unconfirmed ROLLBACK, R2 failure/ambiguous promotion, and Supabase record failure truthfully", async () => {
    const { budget } = loadConfigs();

    // 1. Pre-COMMIT eligibility mismatch (same count, wrong ID) rolls back cleanly
    {
      const approval = makeEnabledApproval("elig-bad");
      const db = makeControlDb();
      const boards = makeIncomingBoards(approval, 20);
      const { client: r2 } = makeMockR2();
      const adapter = createDay1RecoveryAdapter({
        argv: [RECOVERY_CLI_FLAG],
        approval,
        budget,
        controlDb: db,
        expectedMonth: MONTH,
        now: () => NOW_ISO,
        turso: { url: TEST_TURSO_URL, readToken: "ro", writeToken: "rw", fetcher: makeMockTursoFetcher(approval) },
        supabase: { url: TEST_SUPABASE_URL, serviceKey: "k", baselineMonth: MONTH, baselineReads: 0, fetcher: makeMockSupabaseFetcher() },
        r2,
        existingJobs: [],
        incomingBoards: boards,
        buildBackupBytes: async () => ({ bytes: new Uint8Array([1]), stagingKey: "s", targetKey: "t" }),
        runImportStatements: async ({ expectedEligibleIds }) => {
          const wrongIds = [...expectedEligibleIds];
          wrongIds[0] = "wrong-id-same-count";
          return {
            actualEligibleIds: wrongIds,
            actualJobsForFreshness: wrongIds.map((id) => ({ id, lastCheckedAt: NOW_ISO })),
            newGeneration: "g-bad",
            actualMembershipHash: await computeMembershipHash(wrongIds),
          };
        },
      });
      const res = await runDay1RecoveryFlow(adapter.deps);
      expect(res.status).toBe("aborted");
      expect(res.committed).toBe(false);
      expect(res.rolledBack).toBe(true);
      expect(res.rollbackStatus).toBe("confirmed");
      expect(res.errors).toContain("ELIGIBLE_ID_SET_MISMATCH");
      db.close();
    }

    // 2. Network drop during COMMIT -> ambiguous_commit, NO retry, NO false rollback
    {
      const approval = makeEnabledApproval("ambig-c");
      const db = makeControlDb();
      const boards = makeIncomingBoards(approval, 20);
      const { client: r2 } = makeMockR2();
      const adapter = createDay1RecoveryAdapter({
        argv: [RECOVERY_CLI_FLAG],
        approval,
        budget,
        controlDb: db,
        expectedMonth: MONTH,
        now: () => NOW_ISO,
        turso: {
          url: TEST_TURSO_URL,
          readToken: "ro",
          writeToken: "rw",
          fetcher: makeMockTursoFetcher(approval, { commitBehavior: "network_drop" }),
        },
        supabase: { url: TEST_SUPABASE_URL, serviceKey: "k", baselineMonth: MONTH, baselineReads: 0, fetcher: makeMockSupabaseFetcher() },
        r2,
        existingJobs: [],
        incomingBoards: boards,
        buildBackupBytes: async () => ({ bytes: new Uint8Array([1]), stagingKey: "s", targetKey: "t" }),
      });
      const res = await runDay1RecoveryFlow(adapter.deps);
      expect(res.status).toBe("ambiguous_commit");
      expect(res.committed).toBe(false);
      expect(res.rolledBack).toBe(false);
      expect(res.retried).toBe(false);
      expect(res.needsManualVerification).toBe(true);
      expect(res.usageMeasurement).toBe("partial");
      db.close();
    }

    // 3. Pre-COMMIT failure + failed ROLLBACK -> rollbackStatus unconfirmed
    {
      const approval = makeEnabledApproval("rb-fail");
      const db = makeControlDb();
      const boards = makeIncomingBoards(approval, 20);
      const { client: r2 } = makeMockR2();
      const adapter = createDay1RecoveryAdapter({
        argv: [RECOVERY_CLI_FLAG],
        approval,
        budget,
        controlDb: db,
        expectedMonth: MONTH,
        now: () => NOW_ISO,
        turso: {
          url: TEST_TURSO_URL,
          readToken: "ro",
          writeToken: "rw",
          fetcher: makeMockTursoFetcher(approval, { rollbackBehavior: "fail" }),
        },
        supabase: { url: TEST_SUPABASE_URL, serviceKey: "k", baselineMonth: MONTH, baselineReads: 0, fetcher: makeMockSupabaseFetcher() },
        r2,
        existingJobs: [],
        incomingBoards: boards,
        buildBackupBytes: async () => ({ bytes: new Uint8Array([1]), stagingKey: "s", targetKey: "t" }),
        runImportStatements: async () => {
          throw Error("SYNTHETIC_STALE_ABORT");
        },
      });
      const res = await runDay1RecoveryFlow(adapter.deps);
      expect(res.status).toBe("aborted");
      expect(res.rolledBack).toBe(false);
      expect(res.rollbackStatus).toBe("unconfirmed");
      expect(res.needsManualVerification).toBe(true);
      db.close();
    }

    // 4. Post-COMMIT R2 checksum failure & ambiguous promotion -> committed_incomplete
    for (const [label, r2Opts, expectedErr] of [
      ["r2-corrupt", { corruptReadBack: true }, "R2_DOWNLOAD_CHECKSUM_FAILED"],
      ["r2-missing", { missingReadBack: true }, "R2_READBACK_MISSING"],
      ["r2-ambig", { promoteMode: "throw" as const }, "NETWORK_TIMEOUT_PROMOTE"],
      ["r2-head", { promoteMode: "bad_head" as const }, "PROMOTION_HEAD_VERIFY_MISMATCH"],
    ] as const) {
      const approval = makeEnabledApproval(label);
      const db = makeControlDb();
      const boards = makeIncomingBoards(approval, 20);
      const { client: r2 } = makeMockR2(r2Opts);
      const adapter = createDay1RecoveryAdapter({
        argv: [RECOVERY_CLI_FLAG],
        approval,
        budget,
        controlDb: db,
        expectedMonth: MONTH,
        now: () => NOW_ISO,
        turso: { url: TEST_TURSO_URL, readToken: "ro", writeToken: "rw", fetcher: makeMockTursoFetcher(approval) },
        supabase: { url: TEST_SUPABASE_URL, serviceKey: "k", baselineMonth: MONTH, baselineReads: 0, fetcher: makeMockSupabaseFetcher() },
        r2,
        existingJobs: [],
        incomingBoards: boards,
        buildBackupBytes: async ({ recoveryRunId }) => ({
          bytes: gzipSync(Buffer.from(recoveryRunId)),
          stagingKey: `staging/${recoveryRunId}.gz`,
          targetKey: `daily/${recoveryRunId}.gz`,
        }),
      });
      const res = await runDay1RecoveryFlow(adapter.deps);
      expect(res.status).toBe("committed_incomplete");
      expect(res.committed).toBe(true);
      expect(res.published).toBe(false);
      expect(res.rolledBack).toBe(false);
      expect(res.needsManualVerification).toBe(true);
      expect(res.errors).toContain(expectedErr);
      db.close();
    }

    // 5. Post-COMMIT Supabase record_catalogue_usage HTTP 500 -> committed_incomplete
    {
      const approval = makeEnabledApproval("sb-fail");
      const db = makeControlDb();
      const boards = makeIncomingBoards(approval, 20);
      const { client: r2 } = makeMockR2();
      const adapter = createDay1RecoveryAdapter({
        argv: [RECOVERY_CLI_FLAG],
        approval,
        budget,
        controlDb: db,
        expectedMonth: MONTH,
        now: () => NOW_ISO,
        turso: { url: TEST_TURSO_URL, readToken: "ro", writeToken: "rw", fetcher: makeMockTursoFetcher(approval) },
        supabase: { url: TEST_SUPABASE_URL, serviceKey: "k", baselineMonth: MONTH, baselineReads: 0, fetcher: makeMockSupabaseFetcher({ recordStatus: 500 }) },
        r2,
        existingJobs: [],
        incomingBoards: boards,
        buildBackupBytes: async ({ recoveryRunId }) => ({
          bytes: gzipSync(Buffer.from(recoveryRunId)),
          stagingKey: `staging/${recoveryRunId}.gz`,
          targetKey: `daily/${recoveryRunId}.gz`,
        }),
      });
      const res = await runDay1RecoveryFlow(adapter.deps);
      expect(res.status).toBe("committed_incomplete");
      expect(res.committed).toBe(true);
      expect(res.errors).toContain("USAGE_RECORD_HTTP_500");
      db.close();
    }
  });
});

describe("R6B-LOCAL — Supabase Migration Live-Parity & Idempotency (PGlite)", () => {
  const db = new PGlite();
  const m20261203 = readFileSync("supabase/migrations/202612030001_catalogue_usage_ledger.sql", "utf8");
  const m20261211 = readFileSync("supabase/migrations/202612110001_usage_action_digits.sql", "utf8");
  const m20261212a = readFileSync("supabase/migrations/202612120001_usage_evidence_rpc.sql", "utf8");
  const m20261212b = readFileSync("supabase/migrations/202612120002_usage_least_privilege_roles.sql", "utf8");

  beforeAll(async () => {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
    // Simulate manually installed 202612030001 on live project fahvirvrmozvkanmuwnu
    await db.exec(m20261203);

    // Seed exact owner-verified Dec 2026 ledger: 67 events summing to 8,695 reads
    // including the single partial event (3,683 R, action="other")
    await db.query(
      "select public.record_catalogue_usage($1, $2, $3, $4, $5, 0, 125000000)",
      [HISTORICAL_PARTIAL_REQUEST_ID, "2026-12-04T09:43:39.019Z", "other", HISTORICAL_PARTIAL_READS, true],
    );
    const remaining = 8695 - HISTORICAL_PARTIAL_READS; // 5012 across 66 events
    const base = Math.floor(remaining / 66); // 75
    const extra = remaining - base * 66; // 62
    for (let i = 1; i <= 66; i++) {
      const r = base + (i <= extra ? 1 : 0);
      await db.query(
        "select public.record_catalogue_usage($1, $2, $3, $4, false, 0, 125000000)",
        [`dec-seed-ev-${String(i).padStart(3, "0")}`, "2026-12-10T00:00:00Z", "jobs", r],
      );
    }
  }, 30000);

  afterAll(() => db.close());

  it("proves 202612030001 rejects day1_manual, then 202612110001 -> 202612120001 -> 202612120002 apply cleanly & idempotently while preserving all 67 Dec events", async () => {
    // Before 202612110001: digit action is rejected
    await expect(
      db.query("select public.record_catalogue_usage('pre-digit-001', '2026-12-20T00:00:00Z', 'day1_manual', 10, false, 0, 125000000)"),
    ).rejects.toThrow("INVALID_USAGE_EVENT");

    // Apply in exact proposed order, then re-apply to confirm idempotency
    await db.exec(m20261211);
    await db.exec(m20261212a);
    await db.exec(m20261212b);
    await db.exec(m20261211);
    await db.exec(m20261212a);
    await db.exec(m20261212b);

    // Exact Dec 2026 rows preserved untouched
    const totals = await db.query<any>(
      "select rows_read, incomplete from public.catalogue_usage_totals where month = '2026-12'",
    );
    expect(Number(totals.rows[0].rows_read)).toBe(8695);
    expect(totals.rows[0].incomplete).toBe(true);

    const cnt = await db.query<any>(
      "select count(*)::int as c, coalesce(sum(rows_read),0)::bigint as s from public.catalogue_usage_events where month = '2026-12'",
    );
    expect(cnt.rows[0].c).toBe(67);
    expect(Number(cnt.rows[0].s)).toBe(8695);

    // Evidence RPC returns exact live-parity payload
    const ev = (
      await db.query<any>("select public.get_catalogue_usage_evidence('2026-12', 0, 125000000, 50) as r")
    ).rows[0].r;
    expect(ev.month).toBe("2026-12");
    expect(Number(ev.rowsRead)).toBe(8695);
    expect(ev.incomplete).toBe(true);
    expect(Number(ev.partialEventCount)).toBe(1);
    expect(ev.truncated).toBe(false);
    expect(ev.partialEvents[0].requestId).toBe(HISTORICAL_PARTIAL_REQUEST_ID);
    expect(ev.partialEvents[0].action).toBe("other");
    expect(Number(ev.partialEvents[0].rowsRead)).toBe(HISTORICAL_PARTIAL_READS);

    // Documented quirk: malformed p_month returns null fields (caught by TS validator)
    const badEv = (
      await db.query<any>("select public.get_catalogue_usage_evidence('bad', 0, 125000000, 50) as r")
    ).rows[0].r;
    expect(badEv.month).toBeNull();
    expect(badEv.rowsRead).toBeNull();

    // RLS enabled on all 4 tables + zero table privileges for anon/authenticated/custom roles
    const rls = await db.query<any>(
      `select c.relname, c.relrowsecurity
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname like 'catalogue_usage_%' and c.relkind = 'r'
        order by c.relname`,
    );
    expect(rls.rows).toHaveLength(4);
    for (const row of rls.rows) expect(row.relrowsecurity).toBe(true);

    const privCheck = await db.query<any>(
      `select
         has_table_privilege('anon', 'public.catalogue_usage_events', 'SELECT') as anon_t,
         has_table_privilege('authenticated', 'public.catalogue_usage_events', 'SELECT') as auth_t,
         has_table_privilege('catalogue_usage_reader', 'public.catalogue_usage_events', 'SELECT') as reader_t,
         has_function_privilege('anon', 'public.get_catalogue_usage_evidence(text,bigint,bigint,integer)', 'EXECUTE') as anon_fn,
         has_function_privilege('authenticated', 'public.get_catalogue_usage_evidence(text,bigint,bigint,integer)', 'EXECUTE') as auth_fn,
         has_function_privilege('catalogue_usage_reader', 'public.get_catalogue_usage_evidence(text,bigint,bigint,integer)', 'EXECUTE') as reader_fn,
         has_function_privilege('catalogue_usage_recorder', 'public.record_catalogue_usage(text,timestamptz,text,bigint,boolean,bigint,bigint)', 'EXECUTE') as recorder_fn,
         has_function_privilege('catalogue_usage_alert_acker', 'public.ack_catalogue_usage_alert(text,smallint)', 'EXECUTE') as acker_fn,
         has_function_privilege('service_role', 'public.get_catalogue_usage_evidence(text,bigint,bigint,integer)', 'EXECUTE') as svc_ev`,
    );
    expect(privCheck.rows[0]).toEqual({
      anon_t: false,
      auth_t: false,
      reader_t: false,
      anon_fn: false,
      auth_fn: false,
      reader_fn: true,
      recorder_fn: true,
      acker_fn: true,
      svc_ev: true,
    });

    // All 3 custom roles are NOLOGIN NOINHERIT
    const roles = await db.query<any>(
      `select rolname, rolcanlogin, rolinherit from pg_roles
        where rolname in ('catalogue_usage_reader','catalogue_usage_recorder','catalogue_usage_alert_acker')
        order by rolname`,
    );
    expect(roles.rows).toEqual([
      { rolname: "catalogue_usage_alert_acker", rolcanlogin: false, rolinherit: false },
      { rolname: "catalogue_usage_reader", rolcanlogin: false, rolinherit: false },
      { rolname: "catalogue_usage_recorder", rolcanlogin: false, rolinherit: false },
    ]);

    // day1_manual accepted after 202612110001
    const accepted = (
      await db.query<any>(
        "select public.record_catalogue_usage('post-digit-001', '2027-01-02T00:00:00Z', 'day1_manual', 10, false, 0, 125000000) as r",
      )
    ).rows[0].r;
    expect(Number(accepted.rowsRead)).toBe(10);

    // Proof that re-running 202612030001 AFTER 202612110001 REGRESSES the digit regex!
    await db.exec(m20261203);
    await expect(
      db.query(
        "select public.record_catalogue_usage('regressed-001', '2027-01-02T00:00:00Z', 'day1_manual', 10, false, 0, 125000000)",
      ),
    ).rejects.toThrow("INVALID_USAGE_EVENT");
  });
});
