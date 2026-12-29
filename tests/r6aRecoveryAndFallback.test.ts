import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  ACTIVE_POINTER_KEY,
  createInMemoryR2Bucket,
  createShardedFallbackV2Reader,
  publishShardedFallbackV2,
  signFallbackCursor,
  validateFallbackV2Manifest,
  verifyFallbackCursor,
} from "../server/catalogueFallbackV2.ts";
import {
  EXPECTED_PRIOR_RUN_ID,
  HISTORICAL_PARTIAL_READS,
  HISTORICAL_PARTIAL_REQUEST_ID,
  RECOVERY_CLI_FLAG,
  type RecoveryApprovalConfig,
  type RecoveryBudgetConfig,
  type UsageEvidenceSnapshot,
} from "../supabase/functions/_shared/day1RecoveryControl.ts";
import { runDay1RecoveryFlow } from "../supabase/functions/_shared/day1RecoveryRunner.ts";

const BASE_NOW = Date.parse("2026-12-28T12:00:00.000Z");
const SECRET_A = "r6a-cursor-secret-a-0123456789abcdef";
const SECRET_B = "r6a-cursor-secret-b-fedcba9876543210";
const enc = new TextEncoder();
const dec = new TextDecoder();

function makeJobs(count: number, checkedAtMs = BASE_NOW - 10 * 60_000) {
  return Array.from({ length: count }, (_, i) => {
    const id = `r6a-j-${String(i + 1).padStart(3, "0")}`;
    return {
      id,
      company_id: "r6a-c-1",
      company_name: "R6A Test Co",
      company_slug: "r6a-test-co",
      role_slug: `role-${i + 1}`,
      title: `Engineer ${i + 1}`,
      location: "Bengaluru, India",
      work_mode: "Hybrid",
      status: "OPEN",
      source_enabled: 1,
      published_at: new Date(BASE_NOW - 3600_000).toISOString(),
      last_checked_at: new Date(checkedAtMs - i * 1000).toISOString(),
      source_url: `https://private.invalid/src/${id}`,
      application_url: `https://private.invalid/apply/${id}`,
    };
  });
}

const COMPANIES = [
  {
    id: "r6a-c-1",
    name: "R6A Test Co",
    profilePath: "/companies/r6a-test-co",
    careerUrls: ["https://private.invalid/careers"],
  },
];

function createControlDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(
    `CREATE TABLE catalogue_day1_control(
      id INTEGER PRIMARY KEY CHECK(id=1),
      kill_switch INTEGER NOT NULL,
      run_id TEXT NOT NULL,
      allowed_ids TEXT NOT NULL,
      status TEXT NOT NULL,
      log_json TEXT NOT NULL
    )`,
  );
  db.prepare(
    "INSERT INTO catalogue_day1_control(id, kill_switch, run_id, allowed_ids, status, log_json) VALUES(1, 1, ?, '[]', 'aborted', ?)",
  ).run(EXPECTED_PRIOR_RUN_ID, JSON.stringify({ aborted: true, historical: true }));
  return db;
}

function loadRepoRecoveryConfigs() {
  const approval = JSON.parse(
    readFileSync("catalogue/day1-recovery-approval.json", "utf8"),
  ) as RecoveryApprovalConfig;
  const budget = JSON.parse(
    readFileSync("catalogue/day1-recovery-budget.json", "utf8"),
  ) as RecoveryBudgetConfig;
  return { approval, budget };
}

function makeEnabledApproval(): RecoveryApprovalConfig {
  const { approval } = loadRepoRecoveryConfigs();
  return {
    ...approval,
    authorizationEnabled: true,
    authorizationId: "auth-r6a-test-0001",
    recoveryRunId: "day1-recovery-2026-12-28T12-00-00Z",
  };
}

function makeHealthyEvidence(month = "2026-12"): UsageEvidenceSnapshot {
  return {
    month,
    rowsRead: 8581,
    cap: 125_000_000,
    incomplete: true,
    partialEventCount: 1,
    partialEvents: [
      {
        requestId: HISTORICAL_PARTIAL_REQUEST_ID,
        action: "day1_manual",
        rowsRead: HISTORICAL_PARTIAL_READS,
        at: "2026-12-04T09:42:00.000Z",
      },
    ],
    truncated: false,
  };
}

describe("Phase R6A — R5C Fallback V2 Closure Safety", () => {
  it("rejects empty, malformed, and mismatched pointer manifestSha256 and malformed manifest JSON", async () => {
    const { bucket } = createInMemoryR2Bucket();
    await publishShardedFallbackV2({
      bucket,
      generation: "r6a-ptr-gen-1",
      jobs: makeJobs(3),
      companies: COMPANIES,
      now: () => BASE_NOW,
      verifyReadBack: true,
    });
    const ptrRaw = await bucket.get(ACTIVE_POINTER_KEY);
    const ptr = JSON.parse(dec.decode(new Uint8Array(await ptrRaw!.arrayBuffer())));

    for (const badHash of ["", "not-a-sha256", "a".repeat(63)]) {
      await bucket.put(
        ACTIVE_POINTER_KEY,
        enc.encode(JSON.stringify({ ...ptr, manifestSha256: badHash })),
      );
      const r = createShardedFallbackV2Reader({ bucket, cursorSecret: SECRET_A, now: () => BASE_NOW });
      await expect(r.read(new URL("https://x.local/api/catalogue?action=jobs"))).rejects.toMatchObject({
        code: "INVALID_MANIFEST",
      });
    }

    await bucket.put(
      ACTIVE_POINTER_KEY,
      enc.encode(JSON.stringify({ ...ptr, manifestSha256: "f".repeat(64) })),
    );
    const rMismatch = createShardedFallbackV2Reader({ bucket, cursorSecret: SECRET_A, now: () => BASE_NOW });
    await expect(rMismatch.read(new URL("https://x.local/api/catalogue?action=jobs"))).rejects.toMatchObject({
      code: "CHECKSUM_MISMATCH",
    });

    // Restore valid pointer, verify standalone validateFallbackV2Manifest rejects tampered manifestIntegrity
    await bucket.put(ACTIVE_POINTER_KEY, enc.encode(JSON.stringify(ptr)));
    const manRaw = await bucket.get(ptr.manifestKey);
    const man = JSON.parse(dec.decode(new Uint8Array(await manRaw!.arrayBuffer())));
    await expect(
      validateFallbackV2Manifest({ ...man, manifestIntegrity: "0".repeat(64) }, BASE_NOW),
    ).rejects.toMatchObject({ code: "CHECKSUM_MISMATCH" });

    // Malformed manifest JSON fails closed even with matching pointer hash
    const broken = enc.encode("{not-json");
    const cryptoHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", broken)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    await bucket.put(ptr.manifestKey, broken);
    await bucket.put(ACTIVE_POINTER_KEY, enc.encode(JSON.stringify({ ...ptr, manifestSha256: cryptoHash })));
    const rBroken = createShardedFallbackV2Reader({ bucket, cursorSecret: SECRET_A, now: () => BASE_NOW });
    await expect(rBroken.read(new URL("https://x.local/api/catalogue?action=jobs"))).rejects.toMatchObject({
      code: "INVALID_MANIFEST",
    });
  });

  it("isolates cursor signing keys and rejects tampered cursors", async () => {
    const expiresAt = new Date(BASE_NOW + 3600_000).toISOString();
    const cursor = await signFallbackCursor(
      {
        generation: "r6a-cur-gen-1",
        action: "jobs",
        sort: "recent",
        limit: 5,
        page: 2,
        afterId: "r6a-j-005",
        expiresAt,
      },
      SECRET_A,
    );
    await expect(
      verifyFallbackCursor(
        cursor,
        { generation: "r6a-cur-gen-1", action: "jobs", sort: "recent", limit: 5, expiresAt, nowMs: BASE_NOW },
        SECRET_A,
      ),
    ).resolves.toEqual({ page: 2, afterId: "r6a-j-005" });

    await expect(
      verifyFallbackCursor(
        cursor,
        { generation: "r6a-cur-gen-1", action: "jobs", sort: "recent", limit: 5, expiresAt, nowMs: BASE_NOW },
        SECRET_B,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CURSOR" });

    const [p, s] = cursor.split(".");
    await expect(
      verifyFallbackCursor(
        `${p}x.${s}`,
        { generation: "r6a-cur-gen-1", action: "jobs", sort: "recent", limit: 5, expiresAt, nowMs: BASE_NOW },
        SECRET_A,
      ),
    ).rejects.toMatchObject({ code: "INVALID_CURSOR" });
  });

  it("enforces manifest expiry and paginates cleanly if a boundary or intermediate row is expired", async () => {
    const nowPub = BASE_NOW;
    const postedJobs = makeJobs(10, nowPub - 10 * 60_000);
    for (let i = 0; i < 10; i++) {
      postedJobs[i]!.published_at = new Date(nowPub - i * 3600_000).toISOString();
      postedJobs[i]!.last_checked_at =
        i === 4 || i === 5
          ? new Date(nowPub - 71.9 * 3600_000).toISOString()
          : new Date(nowPub - 10 * 60_000).toISOString();
    }
    const { bucket } = createInMemoryR2Bucket();
    await publishShardedFallbackV2({
      bucket,
      generation: "r6a-exp-pag-2",
      jobs: postedJobs,
      companies: COMPANIES,
      now: () => nowPub,
      verifyReadBack: true,
    });
    const rP1 = createShardedFallbackV2Reader({ bucket, cursorSecret: SECRET_A, now: () => nowPub });
    const p1 = (await rP1.read(new URL("https://x.local/api/catalogue?action=jobs&sort=posted&limit=5"))) as any;
    expect(p1.rows.map((r: any) => r.id)).toEqual([
      "r6a-j-001",
      "r6a-j-002",
      "r6a-j-003",
      "r6a-j-004",
      "r6a-j-005",
    ]);

    // 1. Advancing past oldest row + 72h expires the whole manifest fail-closed
    const rExpired = createShardedFallbackV2Reader({
      bucket,
      cursorSecret: SECRET_A,
      now: () => nowPub + 10 * 60_000,
    });
    await expect(
      rExpired.read(new URL(`https://x.local/api/catalogue?action=jobs&sort=posted&limit=5&cursor=${encodeURIComponent(p1.nextCursor)}`)),
    ).rejects.toMatchObject({ code: "MANIFEST_EXPIRED" });

    // 2. If a manifest is still live while rows 5 (afterId) and 6 are individually stale,
    // pagination still advances past afterId and returns fresh rows 7..10 only.
    const liveJobs = makeJobs(10, nowPub - 10 * 60_000);
    for (let i = 0; i < 10; i++) {
      liveJobs[i]!.published_at = new Date(nowPub - i * 3600_000).toISOString();
    }
    const { bucket: liveBucket } = createInMemoryR2Bucket();
    await publishShardedFallbackV2({
      bucket: liveBucket,
      generation: "r6a-exp-pag-3",
      jobs: liveJobs,
      companies: COMPANIES,
      now: () => nowPub,
      verifyReadBack: true,
    });
    const lr1 = createShardedFallbackV2Reader({ bucket: liveBucket, cursorSecret: SECRET_A, now: () => nowPub });
    const lp1 = (await lr1.read(new URL("https://x.local/api/catalogue?action=jobs&sort=posted&limit=5"))) as any;
    expect(lp1.rows.map((r: any) => r.id)).toEqual(["r6a-j-001", "r6a-j-002", "r6a-j-003", "r6a-j-004", "r6a-j-005"]);
    // Simulate boundary row (j-005) and j-006 expiring inside a still-valid manifest shard
    const ptrObj = await liveBucket.get(ACTIVE_POINTER_KEY);
    const ptr = JSON.parse(dec.decode(new Uint8Array(await ptrObj!.arrayBuffer())));
    const manObj = await liveBucket.get(ptr.manifestKey);
    const man = JSON.parse(dec.decode(new Uint8Array(await manObj!.arrayBuffer())));
    const shardRef = man.sorts.posted[0];
    const shardGz = new Uint8Array(await (await liveBucket.get(shardRef.key))!.arrayBuffer());
    const shardArr = JSON.parse(dec.decode(await new Response(new Blob([shardGz]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()));
    shardArr[4].last_checked_at = new Date(nowPub - 80 * 3600_000).toISOString();
    shardArr[5].last_checked_at = new Date(nowPub - 80 * 3600_000).toISOString();
    const newGz = new Uint8Array(await new Response(new Blob([enc.encode(JSON.stringify(shardArr))]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    const newSha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", newGz))).map((b) => b.toString(16).padStart(2, "0")).join("");
    await liveBucket.put(shardRef.key, newGz);
    shardRef.sha256 = newSha;
    shardRef.compressedBytes = newGz.byteLength;
    const { manifestIntegrity: _old, ...rest } = man;
    void _old;
    const newManInt = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(JSON.stringify(rest))))).map((b) => b.toString(16).padStart(2, "0")).join("");
    const newManBytes = enc.encode(JSON.stringify({ ...rest, manifestIntegrity: newManInt }));
    const newManSha = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", newManBytes))).map((b) => b.toString(16).padStart(2, "0")).join("");
    await liveBucket.put(ptr.manifestKey, newManBytes);
    await liveBucket.put(ACTIVE_POINTER_KEY, enc.encode(JSON.stringify({ ...ptr, manifestSha256: newManSha })));

    const lr2 = createShardedFallbackV2Reader({ bucket: liveBucket, cursorSecret: SECRET_A, now: () => nowPub });
    const lp2 = (await lr2.read(new URL(`https://x.local/api/catalogue?action=jobs&sort=posted&limit=5&cursor=${encodeURIComponent(lp1.nextCursor)}`))) as any;
    expect(lp2.rows.map((r: any) => r.id)).toEqual(["r6a-j-007", "r6a-j-008", "r6a-j-009", "r6a-j-010"]);
  });
});

describe("Phase R6A — Controlled Day 1 Recovery Runner", () => {
  it("fails closed with repo default disabled approval or missing CLI flag", async () => {
    const { approval, budget } = loadRepoRecoveryConfigs();
    const db = createControlDb();
    const tx = vi.fn();
    const res1 = await runDay1RecoveryFlow({
      argv: [RECOVERY_CLI_FLAG],
      approval,
      budget,
      db,
      expectedMonth: "2026-12",
      inspectPreflight: vi.fn(),
      executeRecoveryTransaction: tx,
    });
    expect(res1.status).toBe("aborted");
    expect(res1.errors).toContain("RECOVERY_AUTHORIZATION_DISABLED");
    expect(tx).not.toHaveBeenCalled();

    const res2 = await runDay1RecoveryFlow({
      argv: [],
      approval: makeEnabledApproval(),
      budget,
      db,
      expectedMonth: "2026-12",
      inspectPreflight: vi.fn(),
      executeRecoveryTransaction: tx,
    });
    expect(res2.status).toBe("aborted");
    expect(res2.errors).toContain("EXPLICIT_RECOVERY_FLAG_REQUIRED");
    expect(tx).not.toHaveBeenCalled();
  });

  it("archives aborted control row atomically, verifies read-back, keeps kill_switch=1, and prevents replay", async () => {
    const { budget } = loadRepoRecoveryConfigs();
    const approval = makeEnabledApproval();
    const db = createControlDb();
    const publishAfterCommit = vi.fn(async () => ({ status: "published" as const, generation: "gen-r6a-1" }));
    const recordFinalUsage = vi.fn(async () => {});

    const res = await runDay1RecoveryFlow({
      argv: [RECOVERY_CLI_FLAG],
      approval,
      budget,
      db,
      expectedMonth: "2026-12",
      now: () => "2026-12-28T12:00:00.000Z",
      inspectPreflight: async () => ({
        rowsRead: 420,
        rowsWritten: 0,
        measurementKnown: true,
        priorControl: { run_id: EXPECTED_PRIOR_RUN_ID, status: "aborted", kill_switch: 1 },
        sources: approval.approvedSources,
        usageEvidence: makeHealthyEvidence("2026-12"),
      }),
      executeRecoveryTransaction: async () => ({
        commit: { status: "confirmed" },
        rowsRead: 5000,
        rowsWritten: 6000,
        measurementKnown: true,
      }),
      publishAfterCommit,
      recordFinalUsage,
    });

    expect(res.status).toBe("completed_awaiting_confirmation");
    expect(res.archived).toBe(true);
    expect(res.archiveVerified).toBe(true);
    expect(res.committed).toBe(true);
    expect(res.published).toBe(true);
    expect(res.killSwitch).toBe(true);
    expect(res.scheduleInstalled).toBe(false);
    expect(res.day2Approved).toBe(false);
    expect(res.retried).toBe(false);
    expect(res.recordedReads).toBe(5420);
    expect(res.recordedWrites).toBe(6000);
    expect(recordFinalUsage).toHaveBeenCalledWith({
      requestId: `${approval.recoveryRunId}-database`,
      rowsRead: 5420,
      measurement: "complete",
    });

    const ctrl = db.prepare("SELECT kill_switch, status, run_id FROM catalogue_day1_control WHERE id=1").get() as any;
    expect(ctrl.kill_switch).toBe(1);
    expect(ctrl.status).toBe("recovery_prepared");
    expect(ctrl.run_id).toBe(approval.recoveryRunId);

    // Append-only triggers block UPDATE & DELETE
    expect(() =>
      db.exec("UPDATE catalogue_day1_control_archive SET prior_status='x'"),
    ).toThrow(/CONTROL_ARCHIVE_APPEND_ONLY/);
    expect(() =>
      db.exec("DELETE FROM catalogue_day1_control_archive"),
    ).toThrow(/CONTROL_ARCHIVE_APPEND_ONLY/);

    // Replay with same authorization fails closed without duplicate publication
    const replay = await runDay1RecoveryFlow({
      argv: [RECOVERY_CLI_FLAG],
      approval,
      budget,
      db,
      expectedMonth: "2026-12",
      inspectPreflight: async () => ({
        rowsRead: 420,
        rowsWritten: 0,
        measurementKnown: true,
        priorControl: { run_id: ctrl.run_id, status: ctrl.status, kill_switch: 1 },
        sources: approval.approvedSources,
        usageEvidence: makeHealthyEvidence("2026-12"),
      }),
      executeRecoveryTransaction: vi.fn(),
      publishAfterCommit,
    });
    expect(replay.status).toBe("aborted");
    expect(publishAfterCommit).toHaveBeenCalledTimes(1);
  });

  it("handles ambiguous commit, post-commit committed_incomplete, pre-commit rollback, partial usage, and abort signals", async () => {
    const { budget } = loadRepoRecoveryConfigs();
    const approval = makeEnabledApproval();

    // 1. Ambiguous commit: no retry, no rollback, no publish, partial usage preserved
    const dbAmb = createControlDb();
    const rbSpy = vi.fn();
    const pubSpy = vi.fn();
    const usageSpy = vi.fn(async () => {});
    const amb = await runDay1RecoveryFlow({
      argv: [RECOVERY_CLI_FLAG],
      approval,
      budget,
      db: dbAmb,
      expectedMonth: "2026-12",
      inspectPreflight: async () => ({
        rowsRead: 100,
        rowsWritten: 0,
        measurementKnown: true,
        priorControl: { run_id: EXPECTED_PRIOR_RUN_ID, status: "aborted", kill_switch: 1 },
        sources: approval.approvedSources,
        usageEvidence: makeHealthyEvidence("2026-12"),
      }),
      executeRecoveryTransaction: async () => ({
        commit: { status: "ambiguous", error: "COMMIT_TIMEOUT" },
        rowsRead: null,
        rowsWritten: null,
        measurementKnown: false,
      }),
      rollbackTransaction: rbSpy,
      publishAfterCommit: pubSpy,
      recordFinalUsage: usageSpy,
    });
    expect(amb.status).toBe("ambiguous_commit");
    expect(amb.needsManualVerification).toBe(true);
    expect(amb.rolledBack).toBe(false);
    expect(amb.retried).toBe(false);
    expect(amb.recordedReads).toBeNull();
    expect(amb.usageMeasurement).toBe("unknown");
    expect(rbSpy).not.toHaveBeenCalled();
    expect(pubSpy).not.toHaveBeenCalled();
    expect(usageSpy).toHaveBeenCalledWith({
      requestId: `${approval.recoveryRunId}-database`,
      rowsRead: null,
      measurement: "unknown",
    });

    // 2. Confirmed commit + ambiguous promotion -> committed_incomplete (never rolled back)
    const dbInc = createControlDb();
    const inc = await runDay1RecoveryFlow({
      argv: [RECOVERY_CLI_FLAG],
      approval,
      budget,
      db: dbInc,
      expectedMonth: "2026-12",
      inspectPreflight: async () => ({
        rowsRead: 100,
        rowsWritten: 0,
        measurementKnown: true,
        priorControl: { run_id: EXPECTED_PRIOR_RUN_ID, status: "aborted", kill_switch: 1 },
        sources: approval.approvedSources,
        usageEvidence: makeHealthyEvidence("2026-12"),
      }),
      executeRecoveryTransaction: async () => ({
        commit: { status: "confirmed" },
        rowsRead: 200,
        rowsWritten: 300,
        measurementKnown: true,
      }),
      publishAfterCommit: async () => ({ status: "ambiguous_promotion", error: "AMBIGUOUS_PROMOTION" }),
    });
    expect(inc.status).toBe("committed_incomplete");
    expect(inc.committed).toBe(true);
    expect(inc.published).toBe(false);
    expect(inc.rolledBack).toBe(false);
    expect(inc.needsManualVerification).toBe(true);

    // 3. Pre-commit failure with unconfirmed rollback stays unconfirmed
    const dbFail = createControlDb();
    const fail = await runDay1RecoveryFlow({
      argv: [RECOVERY_CLI_FLAG],
      approval,
      budget,
      db: dbFail,
      expectedMonth: "2026-12",
      inspectPreflight: async () => ({
        rowsRead: 100,
        rowsWritten: 0,
        measurementKnown: true,
        priorControl: { run_id: EXPECTED_PRIOR_RUN_ID, status: "aborted", kill_switch: 1 },
        sources: approval.approvedSources,
        usageEvidence: makeHealthyEvidence("2026-12"),
      }),
      executeRecoveryTransaction: async () => ({
        commit: { status: "failed", error: "BATCH_FAILED" },
        rowsRead: 50,
        rowsWritten: 10,
        measurementKnown: false,
      }),
      rollbackTransaction: async () => ({ status: "unconfirmed", error: "ROLLBACK_TIMEOUT" }),
    });
    expect(fail.status).toBe("aborted");
    expect(fail.rolledBack).toBe(false);
    expect(fail.rollbackStatus).toBe("unconfirmed");
    expect(fail.needsManualVerification).toBe(true);
    expect(fail.usageMeasurement).toBe("partial");

    // 4. Preflight write violation aborts before archiving control row
    const dbPre = createControlDb();
    const pre = await runDay1RecoveryFlow({
      argv: [RECOVERY_CLI_FLAG],
      approval,
      budget,
      db: dbPre,
      expectedMonth: "2026-12",
      inspectPreflight: async () => ({
        rowsRead: 100,
        rowsWritten: 1,
        measurementKnown: true,
        priorControl: { run_id: EXPECTED_PRIOR_RUN_ID, status: "aborted", kill_switch: 1 },
        sources: approval.approvedSources,
        usageEvidence: makeHealthyEvidence("2026-12"),
      }),
      executeRecoveryTransaction: vi.fn(),
    });
    expect(pre.status).toBe("aborted");
    expect(pre.archived).toBe(false);
    expect(pre.errors).toContain("PREFLIGHT_WRITES_FORBIDDEN");
  });
});
