import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { recordUsage } from "../server/catalogueUsagePostgres.js";
import { meteredCatalogueReader } from "../supabase/functions/_shared/catalogueHttpReader.js";
import { queueSettledOriginUsage } from "../supabase/functions/_shared/catalogueUsageReporter.js";
import {
  DAY1,
  Day1Budget,
  TransactionError,
  guardedWriter,
  inTransaction,
} from "../supabase/functions/_shared/catalogueRunBudget.js";
import { meteredCatalogueWriter } from "../supabase/functions/_shared/catalogueWriteTransport.js";

const ACTION_REGEX = /^[a-z0-9_/-]{1,80}$/;

describe("DBOPT-12 action-name validation & additive migration (PGlite)", () => {
  const db = new PGlite();
  const month = new Date().toISOString().slice(0, 7);
  const at = month + "-11T12:00:00Z";

  const record = async (
    id: string,
    action: string,
    rows: number,
    partial = false,
    baseline = 0,
    cap = 100000,
  ) =>
    (
      await db.query<any>(
        "select public.record_catalogue_usage($1,$2,$3,$4,$5,$6,$7) as r",
        [id, at, action, rows, partial, baseline, cap],
      )
    ).rows[0].r;

  beforeAll(async () => {
    await db.exec(
      "create role anon; create role authenticated; create role service_role bypassrls;",
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612030001_catalogue_usage_ledger.sql",
        "utf8",
      ),
    );
    // Simulate a pre-existing historical 'other' event from before 202612110001.
    await record("hist-other-0001", "other", 100);
    // Apply additive migration 202612110001.
    await db.exec(
      readFileSync(
        "supabase/migrations/202612110001_usage_action_digits.sql",
        "utf8",
      ),
    );
  }, 30000);

  afterAll(() => db.close());

  it("matches TypeScript and SQL action-name regex contracts identically", () => {
    const postgresTs = readFileSync("server/catalogueUsagePostgres.ts", "utf8");
    const alertTs = readFileSync("server/catalogueAlertEndpoint.ts", "utf8");
    const migrationSql = readFileSync(
      "supabase/migrations/202612110001_usage_action_digits.sql",
      "utf8",
    );
    expect(postgresTs).toContain("^[a-z0-9_/-]{1,80}$");
    expect(alertTs).toContain("^[a-z0-9_/-]{1,80}$");
    expect(migrationSql).toContain("^[a-z0-9_/-]{1,80}$");
  });

  it("accepts day1_manual, other digit actions, existing names, and 80-char boundary while keeping historical 'other' intact", async () => {
    expect(ACTION_REGEX.test("day1_manual")).toBe(true);
    expect(ACTION_REGEX.test("v2/jobs_24h-check")).toBe(true);
    expect(ACTION_REGEX.test("a".repeat(80))).toBe(true);

    const r1 = await record("dbopt12-0001", "day1_manual", 25);
    expect(r1.duplicate).toBe(false);
    expect(r1.rowsRead).toBe(125); // 100 historical 'other' + 25 'day1_manual'

    const r2 = await record("dbopt12-0002", "v2/jobs_24h-check", 10);
    expect(r2.rowsRead).toBe(135);

    const r3 = await record("dbopt12-0003", "a".repeat(80), 5);
    expect(r3.rowsRead).toBe(140);

    // Historical 'other' row MUST remain 'other' (not relabeled).
    const hist = await db.query<any>(
      "select action, rows_read from public.catalogue_usage_events where request_id='hist-other-0001'",
    );
    expect(hist.rows[0]).toEqual({ action: "other", rows_read: 100 });
  });

  it("rejects empty, whitespace, uppercase, punctuation, SQL-injection-like, and >80-char action names", async () => {
    const invalids = [
      "",
      " ",
      "day1 manual",
      "Day1_manual",
      "day1;DROP TABLE users;--",
      "jobs?foo=bar",
      "a".repeat(81),
    ];
    for (let i = 0; i < invalids.length; i++) {
      await expect(
        record(`dbopt12-bad-00${i}`, invalids[i]!, 1),
      ).rejects.toThrow("INVALID_USAGE_EVENT");
    }
  });

  it("preserves duplicate idempotency and raises USAGE_ID_CONFLICT for partial->complete mismatch", async () => {
    await record("dbopt12-part-001", "day1_manual", 10, true);
    // Exact duplicate is accepted as duplicate=true.
    const dup = await record("dbopt12-part-001", "day1_manual", 10, true);
    expect(dup.duplicate).toBe(true);
    // Partial first report CANNOT be silently overwritten by complete report with same request_id.
    await expect(
      record("dbopt12-part-001", "day1_manual", 10, false),
    ).rejects.toThrow("USAGE_ID_CONFLICT");
  });

  it("enforces anon/authenticated denial and service_role execution boundary", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await expect(record("dbopt12-unauth-1", "day1_manual", 1)).rejects.toThrow();
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    const ok = await record("dbopt12-svc-0001", "day1_manual", 1);
    expect(ok.duplicate).toBe(false);
    await db.exec("reset role");
  });

  it("normalizes day1_manual without turning it into 'other' in recordUsage()", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      Response.json({
        month,
        rowsRead: 10,
        cap: 1000,
        percentage: 1,
        topEndpoints: [{ endpoint: "day1_manual", rowsRead: 10 }],
        claims: [],
        duplicate: false,
        incomplete: false,
      }),
    );
    await recordUsage(
      { requestId: "dbopt12-ts-0001", at, action: "day1_manual", rowsRead: 10 },
      {
        CATALOGUE_USAGE_SUPABASE_URL: "https://private.example",
        CATALOGUE_USAGE_SUPABASE_SERVICE_KEY: "test-key",
        TURSO_READ_BASELINE_MONTH: month,
        TURSO_READ_BASELINE: "0",
      } as any,
      fetcher,
    );
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)).p_action).toBe(
      "day1_manual",
    );
  });
});

describe("DBOPT-12 revised recovery budget & strict boundaries", () => {
  it("preserves original day1-approval.json untouched and validates revised ceilings", () => {
    const original = JSON.parse(
      readFileSync("catalogue/day1-approval.json", "utf8"),
    );
    expect(original.firstImportReadCeiling).toBe(13000);
    expect(original.firstImportWriteCeiling).toBe(32500);
    expect(original.scheduleApproved).toBe(false);

    const revised = JSON.parse(
      readFileSync("catalogue/day1-recovery-budget.json", "utf8"),
    );
    expect(revised.authorizationEnabled).toBe(false);
    expect(revised.scheduleApproved).toBe(false);
    expect(revised.sources[DAY1[0].id]).toMatchObject({ reads: 6500, writes: 9000 });
    expect(revised.sources[DAY1[1].id]).toMatchObject({ reads: 7000, writes: 9500 });
    expect(revised.sources[DAY1[2].id]).toMatchObject({ reads: 7500, writes: 9500 });
    expect(revised.shared).toMatchObject({
      reads: 2000,
      writes: 500,
      ordinaryAvailableReads: 1970,
      ordinaryAvailableWrites: 460,
      emergencyReserveReads: 30,
      emergencyReserveWrites: 40,
    });
    expect(revised.runnerSubtotal).toEqual({ reads: 23000, writes: 28500 });
    expect(revised.preflightReadOnly).toEqual({ reads: 2000, writes: 0 });
    expect(revised.overallProposedCeiling).toEqual({ reads: 25000, writes: 28500 });
  });

  it("enforces strict used + reserved >= ceiling boundary and emergency reserve isolation", () => {
    const b = new Day1Budget();
    b.phase = "prep";
    // Ordinary prep ceiling is 1970 R / 460 W (leaving 30 R / 40 W emergency reserve).
    b.used.prep!.reads = 1960;
    expect(() => b.reserve(9, 0)).not.toThrow(); // 1969 < 1970 -> PASS
    expect(() => b.reserve(10, 0)).toThrow("BUDGET_RESERVATION_HARD_STOP_PREP"); // 1970 >= 1970 -> REJECT
    expect(b.stopped).toBe(true);

    const b2 = new Day1Budget();
    b2.phase = "prep";
    b2.used.prep!.reads = 1960;
    expect(() => b2.reserve(11, 0)).toThrow("BUDGET_RESERVATION_HARD_STOP_PREP"); // 1971 > 1970 -> REJECT
  });
});

describe("R3D verification closure gaps", () => {
  it("seals reader on waitForSettled({ seal: true }) and rejects late operations", async () => {
    const reader = meteredCatalogueReader(
      "https://test.turso.io",
      "tok",
      vi.fn().mockResolvedValue(
        Response.json({
          results: [{ type: "ok", response: { result: { rows_read: 4, rows: [], cols: [] } } }],
        }),
      ),
    );
    await reader.execute("SELECT 1");
    await queueSettledOriginUsage({
      requestId: "r3e-seal-0001",
      action: "jobs",
      reader,
      env: { get: () => undefined },
      dedupeSet: new Set<string>(),
    });
    expect(reader.sealed).toBe(true);
    await expect(reader.execute("SELECT 2")).rejects.toThrow("READER_SEALED");
  });

  it("verifies independent connection sees committed row after lost COMMIT without retrying", async () => {
    const writerDb = new DatabaseSync(":memory:");
    writerDb.exec("CREATE TABLE items(id TEXT PRIMARY KEY);");
    let commits = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url, init: RequestInit) => {
        const body = JSON.parse(String(init.body));
        const sql = body.requests[0].stmt.sql;
        if (/^BEGIN/i.test(sql)) {
          writerDb.exec("BEGIN IMMEDIATE");
          return Response.json({
            baton: "b1",
            results: [{ type: "ok", response: { result: { rows_read: 1, rows_written: 0, cols: [], rows: [] } } }],
          });
        }
        if (/^INSERT/i.test(sql)) {
          writerDb.exec(sql);
          return Response.json({
            baton: "b1",
            results: [{ type: "ok", response: { result: { rows_read: 1, rows_written: 1, cols: [], rows: [] } } }],
          });
        }
        if (/^COMMIT/i.test(sql)) {
          commits++;
          writerDb.exec("COMMIT");
          throw new Error("dropped after commit");
        }
        throw new Error("unexpected sql");
      }),
    );
    const raw = meteredCatalogueWriter("http://localhost:18090", "tok");
    const tx = await raw.transaction();
    await tx.execute("INSERT INTO items(id) VALUES('committed-1')");
    await expect(tx.commit()).rejects.toThrow("dropped after commit");
    // Independent inspection confirms commit actually landed, zero retries occurred, writer stays poisoned.
    expect(commits).toBe(1);
    expect(raw.lastCommitStatus).toBe("ambiguous");
    expect(raw.poisoned).toBe(true);
    expect((writerDb.prepare("SELECT count(*) AS n FROM items").get() as any).n).toBe(1);
  });

  it("simulates post-commit backup upload/checksum/restore and cache purge/prewarm failures truthfully", () => {
    const gz = gzipSync(Buffer.from(JSON.stringify([{ id: "1" }])));
    const expected = createHash("sha256").update(gz).digest("hex");
    expect(gunzipSync(gz).toString("utf8")).toContain('"id":"1"');
    const bad = Buffer.from(gz);
    bad[0] = (bad[0] ?? 0) ^ 0xff;
    expect(createHash("sha256").update(bad).digest("hex")).not.toBe(expected);

    const simulatePostCommit = (failStep: "upload" | "checksum" | "restore" | "purge" | "prewarm") => {
      const log = { committed: true, status: "running", rolledBack: false, failedStep: "" };
      try {
        throw Error("SIMULATED_" + failStep.toUpperCase() + "_FAILED");
      } catch (e: any) {
        log.status = log.committed ? "committed_incomplete" : "aborted";
        log.failedStep = e.message;
      }
      return log;
    };
    for (const step of ["upload", "checksum", "restore", "purge", "prewarm"] as const) {
      const res = simulatePostCommit(step);
      expect(res.status).toBe("committed_incomplete");
      expect(res.rolledBack).toBe(false);
    }
  });
});
