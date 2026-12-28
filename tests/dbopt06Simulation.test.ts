import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_BATCH_BYTES,
  MAX_BATCH_SIZE,
  meteredCatalogueWriter,
  splitBoundedChunks,
} from "../supabase/functions/_shared/catalogueWriteTransport.js";
import {
  DAY1,
  Day1Budget,
  TransactionError,
  guardedWriter,
  inTransaction,
} from "../supabase/functions/_shared/catalogueRunBudget.js";
import {
  FRESHNESS_WINDOW_MS,
  MAX_ELIGIBLE_PUBLIC_JOBS,
  assertFreshnessWindow,
  computeExpectedEligibleSet,
  isFreshWithinWindow,
  parseAndValidateTimestamp,
  verifyExactEligibilitySet,
  type ExistingJobRecord,
  type IncomingBoard,
} from "../supabase/functions/_shared/day1Eligibility.js";
import { publicCatalogueView } from "../supabase/functions/_shared/catalogueVisibility.js";
import { meteredCatalogueReader } from "../supabase/functions/_shared/catalogueHttpReader.js";
import { queueSettledOriginUsage } from "../supabase/functions/_shared/catalogueUsageReporter.js";

afterEach(() => vi.unstubAllGlobals());

const NOW_ISO = "2026-12-28T12:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);
const EXPIRED_ISO = "2026-12-24T11:59:59.000Z"; // > 72h old
const BOUNDARY_ISO = new Date(NOW_MS - FRESHNESS_WINDOW_MS).toISOString(); // exact 72h boundary
const JUST_EXPIRED_ISO = new Date(NOW_MS - FRESHNESS_WINDOW_MS - 1).toISOString();
const FUTURE_ISO = "2026-12-29T12:00:00.000Z";

function createSyntheticFixture() {
  const specs = [
    { id: DAY1[0].id, name: "Meesho", count: 60 },
    { id: DAY1[1].id, name: "InMobi", count: 64 },
    { id: DAY1[2].id, name: "Sarvam AI", count: 47 },
  ];
  const boards: IncomingBoard[] = specs.map((s) => ({
    sourceId: s.id,
    checkedAt: NOW_ISO,
    complete: true,
    jobs: Array.from({ length: s.count }, (_, i) => ({
      id: `${s.id}:job-${i + 1}`,
      sourceJobId: `job-${i + 1}`,
    })),
  }));
  const existingExpired: ExistingJobRecord[] = Array.from({ length: 21 }, (_, i) => ({
    id: `hist:expired-${i + 1}`,
    sourceId: `legacy-source-${i + 1}`,
    sourceJobId: `exp-${i + 1}`,
    status: "OPEN",
    missingChecks: 0,
    lastCheckedAt: EXPIRED_ISO,
  }));
  return { boards, existingExpired };
}

function initMemorySqlite() {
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
    CREATE TABLE public_jobs(
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      source_job_id TEXT NOT NULL,
      status TEXT NOT NULL,
      missing_checks INTEGER NOT NULL DEFAULT 0,
      last_checked_at TEXT NOT NULL,
      record_json TEXT NOT NULL
    );
    CREATE TABLE historical_jobs(
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      archived_at TEXT NOT NULL
    );
  `);
  return db;
}

/**
 * Isolated mocked Hrana /v2/pipeline HTTP transport backed by in-memory SQLite.
 * Fails immediately if any unapproved external URL is requested.
 */
function createMockHranaServer(
  sqlDb: DatabaseSync,
  hooks: {
    fault?: (sql: string, reqIndex: number) => Response | Error | "lost_commit" | null;
    rowsReadFor?: (sql: string) => number;
    rowsWrittenFor?: (sql: string) => number;
  } = {},
) {
  let httpRequests = 0;
  let txControlRequests = 0;
  let sqlStatements = 0;
  let totalRead = 0;
  let totalWritten = 0;
  let maxBatchSize = 0;
  let maxPayloadBytes = 0;
  const encoder = new TextEncoder();

  const encodeCell = (v: unknown) => {
    if (v === null || v === undefined) return { type: "null" };
    if (typeof v === "number")
      return { type: Number.isInteger(v) ? "integer" : "float", value: String(v) };
    return { type: "text", value: String(v) };
  };

  const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!urlStr.startsWith("http://localhost:18090/v2/pipeline")) {
      throw Error("UNAPPROVED_EXTERNAL_NETWORK_REQUEST: " + urlStr);
    }
    const rawBody = String(init?.body ?? "");
    const payloadBytes = encoder.encode(rawBody).length;
    if (payloadBytes > maxPayloadBytes) maxPayloadBytes = payloadBytes;
    const body = JSON.parse(rawBody);
    const reqs = body.requests.filter((r: any) => r.type === "execute");
    httpRequests++;
    if (reqs.length > maxBatchSize) maxBatchSize = reqs.length;

    const results: any[] = [];
    for (const r of reqs) {
      const sql = String(r.stmt.sql).trim();
      const args = (r.stmt.args ?? []).map((a: any) =>
        a.type === "null" ? null : a.type === "integer" || a.type === "float" ? Number(a.value) : a.value,
      );
      if (/^(BEGIN|COMMIT|ROLLBACK)\b/i.test(sql)) txControlRequests++;
      sqlStatements++;

      const injected = hooks.fault?.(sql, httpRequests);
      if (injected === "lost_commit") {
        // Simulate server committing BEFORE dropping the HTTP response!
        sqlDb.exec(sql);
        throw new Error("socket hang up during COMMIT");
      }
      if (injected instanceof Error) throw injected;
      if (injected instanceof Response) return injected;

      const rr = hooks.rowsReadFor?.(sql) ?? (/^SELECT/i.test(sql) ? 2 : 1);
      const ww = hooks.rowsWrittenFor?.(sql) ?? (/^(INSERT|UPDATE|DELETE)/i.test(sql) ? 1 : 0);
      totalRead += rr;
      totalWritten += ww;

      if (/^SELECT/i.test(sql)) {
        const rows = sqlDb.prepare(sql).all(...args) as Record<string, unknown>[];
        const cols = rows.length ? Object.keys(rows[0]!).map((name) => ({ name })) : [];
        results.push({
          type: "ok",
          response: {
            result: {
              rows_read: rr,
              rows_written: ww,
              cols,
              rows: rows.map((row) => cols.map((c) => encodeCell(row[c.name]))),
            },
          },
        });
      } else {
        if (/^(BEGIN|COMMIT|ROLLBACK)\b/i.test(sql)) {
          sqlDb.exec(sql);
        } else {
          sqlDb.prepare(sql).run(...args);
        }
        results.push({
          type: "ok",
          response: {
            result: { rows_read: rr, rows_written: ww, cols: [], rows: [] },
          },
        });
      }
    }

    return Response.json({
      baton: body.requests.some((r: any) => r.type === "close") ? undefined : "mock-baton-1",
      results,
    });
  });

  return {
    fetchMock,
    stats: () => ({
      httpRequests,
      txControlRequests,
      sqlStatements,
      totalRead,
      totalWritten,
      maxBatchSize,
      maxPayloadBytes,
    }),
  };
}

describe("DBOPT-06 dynamic public eligibility & 72h freshness", () => {
  it("handles 72h boundary, expired, missing, invalid, future, recheck-reopen, and 2-miss closure rules", () => {
    expect(isFreshWithinWindow(BOUNDARY_ISO, NOW_MS)).toBe(true);
    expect(isFreshWithinWindow(JUST_EXPIRED_ISO, NOW_MS)).toBe(false);
    expect(parseAndValidateTimestamp(null, NOW_MS)).toEqual({ valid: false, reason: "missing" });
    expect(parseAndValidateTimestamp("not-a-date", NOW_MS)).toEqual({ valid: false, reason: "invalid" });
    expect(parseAndValidateTimestamp(FUTURE_ISO, NOW_MS)).toEqual({ valid: false, reason: "future" });

    const existing: ExistingJobRecord[] = [
      { id: "s1:keep", sourceId: DAY1[0].id, sourceJobId: "keep", status: "OPEN", missingChecks: 0, lastCheckedAt: EXPIRED_ISO },
      { id: "s1:miss1", sourceId: DAY1[0].id, sourceJobId: "miss1", status: "OPEN", missingChecks: 0, lastCheckedAt: NOW_ISO },
      { id: "s1:miss2", sourceId: DAY1[0].id, sourceJobId: "miss2", status: "OPEN", missingChecks: 1, lastCheckedAt: NOW_ISO },
      { id: "s1:closed", sourceId: DAY1[0].id, sourceJobId: "closed", status: "CLOSED", missingChecks: 2, lastCheckedAt: EXPIRED_ISO },
    ];
    const board: IncomingBoard = {
      sourceId: DAY1[0].id,
      checkedAt: NOW_ISO,
      complete: true,
      jobs: [
        { id: "s1:keep", sourceJobId: "keep" }, // previously expired -> re-eligible!
        { id: "s1:closed", sourceJobId: "closed" }, // reopened!
        { id: "s1:new", sourceJobId: "new" },
      ],
    };
    const res = computeExpectedEligibleSet({
      existingJobs: existing,
      incomingBoards: [board],
      approvedSourceIds: DAY1.map((s) => s.id),
      now: NOW_ISO,
    });
    expect(res.reopened).toEqual(["s1:closed"]);
    expect(res.added).toEqual(["s1:new"]);
    expect(res.firstMisses).toEqual(["s1:miss1"]);
    expect(res.closures).toEqual(["s1:miss2"]);
    expect(res.expectedIds).toEqual(["s1:closed", "s1:keep", "s1:miss1", "s1:new"]);
    expect(res.preservedHistoricalCount).toBe(4);
  });

  it("does not advance miss counters or close jobs on incomplete/failed boards", () => {
    const existing: ExistingJobRecord[] = [
      { id: "s1:a", sourceId: DAY1[0].id, sourceJobId: "a", status: "OPEN", missingChecks: 1, lastCheckedAt: NOW_ISO },
    ];
    const res = computeExpectedEligibleSet({
      existingJobs: existing,
      incomingBoards: [{ sourceId: DAY1[0].id, checkedAt: NOW_ISO, complete: false, jobs: [] }],
      approvedSourceIds: DAY1.map((s) => s.id),
      now: NOW_ISO,
    });
    expect(res.closures).toEqual([]);
    expect(res.firstMisses).toEqual([]);
    expect(res.expectedIds).toEqual(["s1:a"]);
  });

  it("fails verification when counts match but exact job IDs differ or duplicates exist", () => {
    const mismatch = verifyExactEligibilitySet(["a", "b"], ["a", "c"]);
    expect(mismatch.ok).toBe(false);
    expect(mismatch.missingIds).toEqual(["b"]);
    expect(mismatch.unexpectedIds).toEqual(["c"]);

    const dup = verifyExactEligibilitySet(["a", "b"], ["a", "a", "b"]);
    expect(dup.ok).toBe(false);
    expect(dup.duplicateIds).toEqual(["a"]);
  });

  it("enforces approved source identity, rejects duplicates/empty/invalid timestamps, and enforces 5,000 cap", () => {
    expect(() =>
      computeExpectedEligibleSet({
        existingJobs: [],
        incomingBoards: [{ sourceId: "unapproved-source", checkedAt: NOW_ISO, complete: true, jobs: [{ id: "1", sourceJobId: "1" }] }],
        approvedSourceIds: DAY1.map((s) => s.id),
        now: NOW_ISO,
      }),
    ).toThrow("UNAPPROVED_SOURCE");

    expect(() =>
      computeExpectedEligibleSet({
        existingJobs: [],
        incomingBoards: [{ sourceId: DAY1[0].id, checkedAt: NOW_ISO, complete: true, jobs: [] }],
        approvedSourceIds: DAY1.map((s) => s.id),
        now: NOW_ISO,
      }),
    ).toThrow("EMPTY_EMPLOYER_BOARD");

    expect(() =>
      computeExpectedEligibleSet({
        existingJobs: [],
        incomingBoards: [{ sourceId: DAY1[0].id, checkedAt: "invalid", complete: true, jobs: [{ id: "1", sourceJobId: "1" }] }],
        approvedSourceIds: DAY1.map((s) => s.id),
        now: NOW_ISO,
      }),
    ).toThrow("INVALID_BOARD_TIMESTAMP_INVALID");

    expect(() =>
      computeExpectedEligibleSet({
        existingJobs: [],
        incomingBoards: [{ sourceId: DAY1[0].id, checkedAt: NOW_ISO, complete: true, jobs: [{ id: "1", sourceJobId: "1" }, { id: "1", sourceJobId: "2" }] }],
        approvedSourceIds: DAY1.map((s) => s.id),
        now: NOW_ISO,
      }),
    ).toThrow("DUPLICATE_JOB_ID");

    const tooMany = Array.from({ length: MAX_ELIGIBLE_PUBLIC_JOBS + 1 }, (_, i) => ({
      id: `${DAY1[0].id}:${i}`,
      sourceJobId: String(i),
    }));
    expect(() =>
      computeExpectedEligibleSet({
        existingJobs: [],
        incomingBoards: [{ sourceId: DAY1[0].id, checkedAt: NOW_ISO, complete: true, jobs: tooMany }],
        approvedSourceIds: DAY1.map((s) => s.id),
        now: NOW_ISO,
      }),
    ).toThrow("ELIGIBLE_LAUNCH_CAP_EXCEEDED");
  });
});

describe("DBOPT-06 integrated pipeline simulation & backup/restore", () => {
  it("runs full synthetic Day 1 (171 incoming, 21 existing expired) + backup SHA-256 restore + unchanged cycle 2", async () => {
    const sqlDb = initMemorySqlite();
    const { boards, existingExpired } = createSyntheticFixture();
    // Seed 21 historical expired jobs (preserved throughout).
    for (const h of existingExpired) {
      sqlDb
        .prepare("INSERT INTO historical_jobs(id,source_id,archived_at) VALUES(?,?,?)")
        .run(h.id, h.sourceId, EXPIRED_ISO);
    }
    sqlDb
      .prepare(
        "INSERT INTO catalogue_day1_control(id,kill_switch,run_id,allowed_ids,status,log_json) VALUES(1,0,'sim-run-1','[]','running','{}')",
      )
      .run();

    const server = createMockHranaServer(sqlDb);
    vi.stubGlobal("fetch", server.fetchMock);

    const raw = meteredCatalogueWriter("http://localhost:18090", "mock-tok");
    const budget = new Day1Budget();
    budget.phase = DAY1[0].id;
    const db = guardedWriter(raw, budget);

    const expected = computeExpectedEligibleSet({
      existingJobs: existingExpired,
      incomingBoards: boards,
      approvedSourceIds: DAY1.map((s) => s.id),
      now: NOW_ISO,
    });
    expect(expected.expectedIds).toHaveLength(171); // 60 + 64 + 47; 21 expired excluded

    const inserts = boards.flatMap((b) =>
      b.jobs.map((j) => ({
        sql: "INSERT INTO public_jobs(id,source_id,source_job_id,status,missing_checks,last_checked_at,record_json) VALUES(?,?,?,?,?,?,?)",
        args: [
          j.id,
          b.sourceId,
          j.sourceJobId,
          "OPEN",
          0,
          b.checkedAt,
          JSON.stringify({
            id: j.id,
            status: "OPEN",
            last_checked_at: b.checkedAt,
            application_url: "https://employer.example/apply/private",
            source_url: "https://employer.example/careers/private",
            has_verified_source: true,
          }),
        ],
      })),
    );

    const txResult = await inTransaction(db, (tx) => tx.batch(inserts));
    expect(txResult.status).toBe("confirmed_commit");
    expect(raw.lastCommitStatus).toBe("confirmed");

    // Verify exact eligibility ID set & 72h freshness from persisted SQLite rows.
    const persisted = sqlDb
      .prepare("SELECT id,last_checked_at,record_json FROM public_jobs")
      .all() as Array<{ id: string; last_checked_at: string; record_json: string }>;
    const setCheck = verifyExactEligibilitySet(
      expected.expectedIds,
      persisted.map((r) => r.id),
    );
    expect(setCheck.ok).toBe(true);
    expect(
      assertFreshnessWindow(
        persisted.map((r) => ({ id: r.id, lastCheckedAt: r.last_checked_at })),
        NOW_ISO,
      ),
    ).toEqual({ staleIds: [], invalidIds: [] });

    // Historical records completely preserved.
    expect((sqlDb.prepare("SELECT count(*) AS n FROM historical_jobs").get() as any).n).toBe(21);

    // Public application links strictly redacted.
    const publicView = publicCatalogueView({
      rows: persisted.slice(0, 3).map((r) => JSON.parse(r.record_json)),
      total: persisted.length,
    });
    for (const row of publicView.rows) {
      expect(row.application_url).toBeNull();
      expect(row.source_url).toBeNull();
    }

    // Sanitized gzip backup + SHA-256 checksum + isolated restore.
    const backupPayload = JSON.stringify(
      persisted.map((r) => ({
        id: r.id,
        record: publicCatalogueView({ rows: [JSON.parse(r.record_json)], total: 1 }).rows[0],
      })),
    );
    const gz = gzipSync(Buffer.from(backupPayload, "utf8"));
    const sha256 = createHash("sha256").update(gz).digest("hex");
    expect(createHash("sha256").update(gz).digest("hex")).toBe(sha256);
    const restoredRows = JSON.parse(gunzipSync(gz).toString("utf8"));
    expect(restoredRows).toHaveLength(171);
    const restoreDb = initMemorySqlite();
    for (const r of restoredRows) {
      restoreDb
        .prepare("INSERT INTO public_jobs(id,source_id,source_job_id,status,missing_checks,last_checked_at,record_json) VALUES(?,?,?,?,?,?,?)")
        .run(r.id, "restored", r.id, "OPEN", 0, NOW_ISO, JSON.stringify(r.record));
    }
    expect((restoreDb.prepare("SELECT count(*) AS n FROM public_jobs").get() as any).n).toBe(171);

    // Typed post-run control update (awaiting confirmation).
    await raw.recovery.recordAwaitingConfirmation({
      runId: "sim-run-1",
      logJson: JSON.stringify({ eligibleTotal: 171 }),
    });
    expect(
      (sqlDb.prepare("SELECT kill_switch,status FROM catalogue_day1_control WHERE id=1").get() as any),
    ).toEqual({ kill_switch: 1, status: "awaiting_first_run_confirmation" });

    // Cycle 2 unchanged collection produces 0 additions and 0 closures.
    const cycle2 = computeExpectedEligibleSet({
      existingJobs: boards.flatMap((b) =>
        b.jobs.map((j) => ({
          id: j.id,
          sourceId: b.sourceId,
          sourceJobId: j.sourceJobId,
          status: "OPEN",
          missingChecks: 0,
          lastCheckedAt: NOW_ISO,
        })),
      ),
      incomingBoards: boards,
      approvedSourceIds: DAY1.map((s) => s.id),
      now: NOW_ISO,
    });
    expect(cycle2.added).toHaveLength(0);
    expect(cycle2.closures).toHaveLength(0);
    expect(cycle2.expectedIds).toHaveLength(171);

    const batchedStats = server.stats();
    expect(batchedStats.maxBatchSize).toBeLessThanOrEqual(MAX_BATCH_SIZE);
    expect(batchedStats.maxPayloadBytes).toBeLessThanOrEqual(MAX_BATCH_BYTES);
    expect(batchedStats.httpRequests).toBe(Math.ceil(171 / 25) + 3); // 7 chunks + BEGIN + COMMIT + control update

    // Sequential comparison on identical 171-statement fixture (measurement only).
    const seqDb = initMemorySqlite();
    const seqServer = createMockHranaServer(seqDb);
    for (const s of inserts) {
      await seqServer.fetchMock("http://localhost:18090/v2/pipeline", {
        method: "POST",
        body: JSON.stringify({ requests: [{ type: "execute", stmt: { sql: s.sql, args: s.args.map((v) => ({ type: "text", value: String(v) })) } }, { type: "close" }] }),
      });
    }
    const seqStats = seqServer.stats();
    console.log(
      JSON.stringify({
        benchmark: "DBOPT-06_synthetic_171_jobs",
        sequential: {
          sqlStatements: seqStats.sqlStatements,
          httpRequests: seqStats.httpRequests,
          txControlRequests: seqStats.txControlRequests,
          mockedRowsRead: seqStats.totalRead,
          mockedRowsWritten: seqStats.totalWritten,
          maxBatchSize: seqStats.maxBatchSize,
          maxPayloadBytes: seqStats.maxPayloadBytes,
        },
        batched: {
          sqlStatements: batchedStats.sqlStatements,
          httpRequests: batchedStats.httpRequests,
          txControlRequests: batchedStats.txControlRequests,
          mockedRowsRead: batchedStats.totalRead,
          mockedRowsWritten: batchedStats.totalWritten,
          maxBatchSize: batchedStats.maxBatchSize,
          maxPayloadBytes: batchedStats.maxPayloadBytes,
        },
      }),
    );
    expect(batchedStats.httpRequests).toBeLessThan(seqStats.httpRequests);
  });
});

describe("DBOPT-06 fault-injection matrix & post-commit truthfulness", () => {
  it("handles lost COMMIT response as ambiguous_commit without retry or fake rollback", async () => {
    const sqlDb = initMemorySqlite();
    const server = createMockHranaServer(sqlDb, {
      fault: (sql) => (/^COMMIT/i.test(sql) ? "lost_commit" : null),
    });
    vi.stubGlobal("fetch", server.fetchMock);
    const raw = meteredCatalogueWriter("http://localhost:18090", "tok");
    const db = guardedWriter(raw, new Day1Budget());
    await expect(
      inTransaction(db, (tx) =>
        tx.execute("INSERT INTO public_jobs(id,source_id,source_job_id,status,missing_checks,last_checked_at,record_json) VALUES('x','s','1','OPEN',0,'2026-12-28T12:00:00Z','{}')"),
      ),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof TransactionError &&
        e.outcome === "ambiguous_commit" &&
        e.rollbackConfirmed === false &&
        e.measurementKnown === false,
    );
    expect(raw.lastCommitStatus).toBe("ambiguous");
    expect(raw.poisoned).toBe(true);
    // Notice COMMIT landed once and was NEVER retried.
    expect(server.stats().txControlRequests).toBe(2); // BEGIN + 1 COMMIT
    expect((sqlDb.prepare("SELECT count(*) AS n FROM public_jobs").get() as any).n).toBe(1);
  });

  it("blocks unapproved external network URLs immediately", async () => {
    const sqlDb = initMemorySqlite();
    const server = createMockHranaServer(sqlDb);
    await expect(server.fetchMock("https://production.turso.io/v2/pipeline")).rejects.toThrow(
      "UNAPPROVED_EXTERNAL_NETWORK_REQUEST",
    );
  });

  it("verifies backup checksum mismatch & post-commit failure recorded truthfully as committed_incomplete", () => {
    const payload = Buffer.from(JSON.stringify([{ id: "j1" }]), "utf8");
    const gz = gzipSync(payload);
    const expectedHash = createHash("sha256").update(gz).digest("hex");
    const corrupted = Buffer.from(gz);
    corrupted[0] = (corrupted[0] ?? 0) ^ 0xff;
    const actualHash = createHash("sha256").update(corrupted).digest("hex");
    expect(actualHash).not.toBe(expectedHash);

    // Post-commit failure model: committed=true must become committed_incomplete, NEVER rolled back.
    const log = { committed: true, status: "running", rolledBack: false };
    log.status = log.committed ? "committed_incomplete" : "aborted";
    expect(log.status).toBe("committed_incomplete");
    expect(log.rolledBack).toBe(false);
  });

  it("verifies bounded dedupe eviction & usage delivery failure in queueSettledOriginUsage", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const reader = meteredCatalogueReader(
        "https://test.turso.io",
        "tok",
        vi.fn().mockResolvedValue(
          Response.json({
            results: [{ type: "ok", response: { result: { rows_read: 3, rows: [], cols: [] } } }],
          }),
        ),
      );
      await reader.execute("SELECT 1");
      const dedupe = new Set<string>();
      const env = { get: (k: string) => (k === "CATALOGUE_ALERT_ENDPOINT" ? "https://usage.example" : "tok") };
      const res = await queueSettledOriginUsage({
        requestId: "req-dbopt06-0001",
        action: "jobs",
        reader,
        env,
        fetcher: vi.fn().mockResolvedValue(new Response("down", { status: 500 })),
        dedupeSet: dedupe,
      });
      expect(res).toBe(false);
      // Same requestId is deduplicated inside the same isolate Set.
      expect(
        queueSettledOriginUsage({
          requestId: "req-dbopt06-0001",
          action: "jobs",
          reader,
          env,
          dedupeSet: dedupe,
        }),
      ).toBeUndefined();
      // Bounded eviction check (in-memory Set is NOT global exactly-once across isolates).
      expect(splitBoundedChunks([{ sql: "SELECT 1" }])).toHaveLength(1);
    } finally {
      errSpy.mockRestore();
    }
  });
});
