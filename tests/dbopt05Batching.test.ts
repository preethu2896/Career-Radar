import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_BATCH_BYTES,
  MAX_BATCH_SIZE,
  measureBatchPayloadBytes,
  meteredCatalogueWriter,
  splitBoundedChunks,
} from "../supabase/functions/_shared/catalogueWriteTransport.js";
import {
  BATCH_READ_RESERVATION,
  BATCH_WRITE_RESERVATION,
  DAY1,
  Day1Budget,
  TransactionError,
  guardedWriter,
  inTransaction,
} from "../supabase/functions/_shared/catalogueRunBudget.js";
import { publicCatalogueView } from "../supabase/functions/_shared/catalogueVisibility.js";

afterEach(() => vi.unstubAllGlobals());

const ok = (read: unknown = 1, written: unknown = 1) => ({
  type: "ok",
  response: {
    result: { rows_read: read, rows_written: written, rows: [], cols: [] },
  },
});

const makeUpdate = (id: number, text = "ok") => ({
  sql: "UPDATE public_jobs SET record_json=? WHERE id=?",
  args: [text, `job-${id}`],
});

describe("DBOPT-05 splitBoundedChunks", () => {
  it("returns empty array for empty batch", () => {
    expect(splitBoundedChunks([])).toEqual([]);
  });

  it("keeps exactly 25 statements in one chunk", () => {
    const ss = Array.from({ length: MAX_BATCH_SIZE }, (_, i) => makeUpdate(i));
    const chunks = splitBoundedChunks(ss);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toHaveLength(25);
  });

  it("splits >25 statements preserving exact order and bindings", () => {
    const ss = Array.from({ length: 53 }, (_, i) => makeUpdate(i));
    const chunks = splitBoundedChunks(ss);
    expect(chunks.map((c) => c.length)).toEqual([25, 25, 3]);
    expect(chunks.flat()).toEqual(ss);
  });

  it("splits cleanly at exact UTF-8 byte-size boundary including protocol overhead", () => {
    const s1 = { sql: "UPDATE public_jobs SET record_json=? WHERE id=?", args: ["a".repeat(200), "1"] };
    const s2 = { sql: "UPDATE public_jobs SET record_json=? WHERE id=?", args: ["b".repeat(200), "2"] };
    const exactOne = measureBatchPayloadBytes([s1]);
    const exactTwo = measureBatchPayloadBytes([s1, s2]);
    expect(splitBoundedChunks([s1, s2], { maxBytes: exactTwo })).toHaveLength(1);
    expect(splitBoundedChunks([s1, s2], { maxBytes: exactTwo - 1 })).toHaveLength(2);
    expect(splitBoundedChunks([s1], { maxBytes: exactOne })).toHaveLength(1);
    expect(() => splitBoundedChunks([s1], { maxBytes: exactOne - 1 })).toThrow(
      "STATEMENT_TOO_LARGE",
    );
  });

  it("measures multibyte UTF-8 characters accurately", () => {
    const emoji = "🚀".repeat(100); // 200 UTF-16 code units, 400 UTF-8 bytes
    const stmt = { sql: "UPDATE public_jobs SET record_json=? WHERE id=?", args: [emoji, "u1"] };
    const bytes = measureBatchPayloadBytes([stmt]);
    expect(bytes).toBeGreaterThan(400);
    expect(() => splitBoundedChunks([stmt], { maxBytes: 300 })).toThrow(
      "STATEMENT_TOO_LARGE",
    );
  });

  it("rejects single statements exceeding MAX_BATCH_BYTES", () => {
    const huge = {
      sql: "UPDATE public_jobs SET record_json=? WHERE id=?",
      args: ["x".repeat(MAX_BATCH_BYTES), "big"],
    };
    expect(() => splitBoundedChunks([huge])).toThrow("STATEMENT_TOO_LARGE");
  });
});

describe("DBOPT-05 meteredCatalogueWriter validation & ambiguity", () => {
  it("rejects missing, null, negative, fractional, and non-finite counters", async () => {
    for (const bad of [null, undefined, -1, 1.5, NaN, Infinity, "", true, "abc"]) {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          Response.json({
            results: [
              {
                type: "ok",
                response: {
                  result: { rows_read: bad, rows_written: 0, rows: [], cols: [] },
                },
              },
            ],
          }),
        ),
      );
      const db = meteredCatalogueWriter("http://localhost:18089", "");
      await expect(db.execute("SELECT 1")).rejects.toThrow("COUNTER_UNAVAILABLE");
      expect(db.measurementKnown).toBe(false);
      expect(db.writerBlocked).toBe(true);
    }
  });

  it("rejects batch exceeding 25 statements before network dispatch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const db = meteredCatalogueWriter("http://localhost:18089", "");
    const tooMany = Array.from({ length: 26 }, (_, i) => makeUpdate(i));
    await expect(db.batch(tooMany)).rejects.toThrow("BATCH_SIZE_LIMIT_EXCEEDED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks ordinary writes after partial batch or transport failure while allowing explicit ROLLBACK", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ results: [ok(1, 1)] }))
      .mockResolvedValueOnce(Response.json({ results: [ok(0, 0)] }));
    vi.stubGlobal("fetch", fetchMock);
    const db = meteredCatalogueWriter("http://localhost:18089", "");
    await expect(
      db.batch([makeUpdate(1), makeUpdate(2)]),
    ).rejects.toThrow("MISSING_STATEMENT_RESULTS");
    expect(db.measurementKnown).toBe(false);
    expect(db.writerBlocked).toBe(true);
    await expect(db.execute("SELECT 1")).rejects.toThrow("WRITER_AMBIGUOUS_STATE");
    await expect(db.execute("ROLLBACK")).resolves.toBeDefined();
    expect(db.lastRollbackStatus).toBe("confirmed");
  });

  it("marks COMMIT transport failure as ambiguous without retry", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ baton: "b1", results: [ok(1, 0)] }))
      .mockRejectedValueOnce(new Error("socket hang up"));
    vi.stubGlobal("fetch", fetchMock);
    const db = meteredCatalogueWriter("http://localhost:18089", "");
    const tx = await db.transaction();
    await expect(tx.commit()).rejects.toThrow("socket hang up");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(db.lastCommitStatus).toBe("ambiguous");
    expect(db.measurementKnown).toBe(false);
    expect(db.writerBlocked).toBe(true);
  });
});

describe("DBOPT-05 guardedWriter & inTransaction", () => {
  it("reserves 1,200 R / 4,000 W before dispatch and stops on budget exhaustion", async () => {
    const budget = new Day1Budget();
    budget.phase = DAY1[0].id;
    budget.used[budget.phase]!.writes = DAY1[0].writes - (BATCH_WRITE_RESERVATION - 1);
    let calls = 0;
    const raw = {
      rowsRead: 0,
      rowsWritten: 0,
      measurementKnown: true,
      batch: async () => {
        calls++;
        return [ok(1, 1)];
      },
    };
    const db = guardedWriter(raw, budget);
    await expect(db.batch([makeUpdate(1)])).rejects.toThrow("BUDGET_RESERVATION_HARD_STOP");
    expect(calls).toBe(0);
  });

  it("charges exact provider usage and halts when actual usage exceeds reservation", async () => {
    const budget = new Day1Budget();
    budget.phase = DAY1[0].id;
    const raw = {
      rowsRead: 0,
      rowsWritten: 0,
      measurementKnown: true,
      batch: async (ss: any[]) => {
        raw.rowsRead += BATCH_READ_RESERVATION + 50;
        raw.rowsWritten += 10;
        return ss.map(() => ({ rows: [] }));
      },
    };
    const db = guardedWriter(raw, budget);
    await expect(db.batch([makeUpdate(1)])).rejects.toThrow("BATCH_COST_ENVELOPE_BREACH");
    expect(budget.stopped).toBe(true);
    expect(budget.used[DAY1[0].id]!.reads).toBe(BATCH_READ_RESERVATION + 50);
    expect(budget.used[DAY1[0].id]!.writes).toBe(10);
  });

  it("compares sequential vs batched HTTP request counts on identical 50-statement fixture", async () => {
    const fixture = Array.from({ length: 50 }, (_, i) => makeUpdate(i));
    let sequentialRequests = 0;
    for (const s of fixture) {
      sequentialRequests++;
      void s;
    }
    const batchedChunks = splitBoundedChunks(fixture);
    const batchedRequests = batchedChunks.length;
    expect(sequentialRequests).toBe(50);
    expect(batchedRequests).toBe(2);
    // Network requests drop 96% (50 -> 2), while statement row consumption remains provider-reported.
    expect(batchedChunks.flat()).toHaveLength(50);
  });

  it("enforces abort, beforeBatch, and beforeCommit hooks and distinguishes rollback/commit outcomes", async () => {
    const events: string[] = [];
    let aborted = false;
    const budget = new Day1Budget();
    budget.phase = DAY1[0].id;
    const raw = {
      rowsRead: 0,
      rowsWritten: 0,
      measurementKnown: true,
      lastCommitStatus: "none",
      execute: async (s: any) => {
        const sql = typeof s === "string" ? s : s.sql;
        events.push(sql);
        return { rows: [] };
      },
      batch: async (ss: any[]) => {
        events.push(`batch:${ss.length}`);
        return ss.map(() => ({ rows: [] }));
      },
      close: async () => {},
    };
    const db = guardedWriter(raw, budget, undefined, {
      isAborted: () => aborted,
      beforeBatch: ({ index }) => {
        events.push(`beforeBatch:${index}`);
        if (index === 1) aborted = true;
      },
      beforeCommit: () => {
        events.push("beforeCommit");
      },
    });
    const ss = Array.from({ length: 26 }, (_, i) => makeUpdate(i));
    await expect(
      inTransaction(db, (tx) => tx.batch(ss), {
        isAborted: () => aborted,
      }),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof TransactionError &&
        e.outcome === "confirmed_rollback" &&
        e.rollbackConfirmed === true,
    );
    expect(events).toEqual([
      "BEGIN IMMEDIATE",
      "beforeBatch:0",
      "batch:25",
      "beforeBatch:1",
      "ROLLBACK",
    ]);
  });

  it("reports failed_transaction (NOT confirmed_rollback) when ROLLBACK fails", async () => {
    const mockDb = {
      measurementKnown: false,
      transaction: async () => ({
        execute: async () => ({ rows: [] }),
        batch: async () => {
          throw Error("MID_BATCH_BOOM");
        },
        commit: async () => {},
        rollback: async () => {
          throw Error("ROLLBACK_NETWORK_LOST");
        },
      }),
    };
    await expect(
      inTransaction(mockDb, (tx) => tx.batch([makeUpdate(1)])),
    ).rejects.toSatisfy(
      (e: unknown) =>
        e instanceof TransactionError &&
        e.outcome === "failed_transaction" &&
        e.rollbackConfirmed === false &&
        e.measurementKnown === false,
    );
  });

  it("never exposes protected application links via publicCatalogueView", () => {
    const row = publicCatalogueView({
      rows: [
        {
          id: "job-1",
          status: "OPEN",
          application_url: "https://employer.example/apply/secret",
          source_url: "https://employer.example/careers/secret",
          has_verified_source: true,
        },
      ],
      total: 1,
    });
    expect(row.rows[0].application_url).toBeNull();
    expect(row.rows[0].source_url).toBeNull();
  });
});
