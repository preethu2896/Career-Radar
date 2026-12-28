import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isStrictNonNegativeSafeInt,
  meteredCatalogueReader,
} from "../supabase/functions/_shared/catalogueHttpReader.js";
import { queueSettledOriginUsage } from "../supabase/functions/_shared/catalogueUsageReporter.js";
import { meteredCatalogueWriter } from "../supabase/functions/_shared/catalogueWriteTransport.js";
import {
  DAY1,
  Day1Budget,
  guardedWriter,
} from "../supabase/functions/_shared/catalogueRunBudget.js";

afterEach(() => vi.unstubAllGlobals());

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const okResp = (read: unknown = 1, written: unknown = 0, baton?: string) =>
  Response.json({
    ...(baton ? { baton } : {}),
    results: [
      {
        type: "ok",
        response: {
          result: { rows_read: read, rows_written: written, rows: [], cols: [] },
        },
      },
    ],
  });

const envFrom = (map: Record<string, string>) => ({
  get: (k: string) => map[k],
});

describe("DBOPT-09/10/11 reader strict counters & monotonic latch", () => {
  it("validates strict counters and preserves valid zero", () => {
    expect(isStrictNonNegativeSafeInt(0)).toBe(true);
    expect(isStrictNonNegativeSafeInt("0")).toBe(true);
    expect(isStrictNonNegativeSafeInt(42)).toBe(true);
    for (const bad of [
      null,
      undefined,
      -1,
      1.5,
      NaN,
      Infinity,
      -Infinity,
      true,
      false,
      "",
      "1.5",
      "-2",
      "abc",
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      expect(isStrictNonNegativeSafeInt(bad)).toBe(false);
    }
  });

  it("never resets unknownFailure latch when overlapping success finishes after failure", async () => {
    const d1 = deferred<Response>();
    const d2 = deferred<Response>();
    const fetcher = vi
      .fn()
      .mockReturnValueOnce(d1.promise)
      .mockReturnValueOnce(d2.promise);
    const reader = meteredCatalogueReader("https://test.turso.io", "tok", fetcher);

    const p1 = reader.execute("SELECT 1");
    const p2 = reader.execute("SELECT 2");
    expect(reader.inFlight).toBe(2);

    d1.resolve(okResp(null));
    await expect(p1).rejects.toThrow("ROWS_READ_UNAVAILABLE");
    expect(reader.unknownFailure).toBe(true);
    expect(reader.measurementKnown).toBe(false);

    d2.resolve(okResp(7));
    await expect(p2).resolves.toMatchObject({ rowsRead: 7 });
    // Overlapping success MUST NOT clear earlier unknownFailure!
    expect(reader.unknownFailure).toBe(true);
    expect(reader.measurementKnown).toBe(false);
    expect(reader.knownRowsRead).toBe(7);
    expect(reader.measurementStatus).toBe("partial");
    expect(reader.inFlight).toBe(0);
  });

  it("handles failure -> success and success -> failure and multiple overlapping failures", async () => {
    const r1 = meteredCatalogueReader(
      "https://test.turso.io",
      "tok",
      vi
        .fn()
        .mockResolvedValueOnce(new Response("err", { status: 500 }))
        .mockResolvedValueOnce(okResp(5)),
    );
    await expect(r1.execute("SELECT 1")).rejects.toThrow("CATALOGUE_HTTP_500");
    await expect(r1.execute("SELECT 2")).resolves.toMatchObject({ rowsRead: 5 });
    expect(r1.measurementStatus).toBe("partial");
    expect(r1.knownRowsRead).toBe(5);

    const r2 = meteredCatalogueReader(
      "https://test.turso.io",
      "tok",
      vi
        .fn()
        .mockResolvedValueOnce(okResp(3))
        .mockResolvedValueOnce(new Response("err", { status: 429 }))
        .mockRejectedValueOnce(new Error("boom")),
    );
    await expect(r2.execute("SELECT 1")).resolves.toMatchObject({ rowsRead: 3 });
    await expect(r2.execute("SELECT 2")).rejects.toThrow("CATALOGUE_HTTP_429");
    await expect(r2.execute("SELECT 3")).rejects.toThrow("boom");
    expect(r2.measurementKnown).toBe(false);
    expect(r2.knownRowsRead).toBe(3);
    expect(r2.measurementStatus).toBe("partial");
  });

  it("retains valid lower-bound rows_read returned alongside SQL failure", async () => {
    const reader = meteredCatalogueReader(
      "https://test.turso.io",
      "tok",
      vi.fn().mockResolvedValue(
        Response.json({
          results: [
            {
              type: "error",
              error: { code: "SQL_ERR" },
              response: { result: { rows_read: 9, rows: [], cols: [] } },
            },
          ],
        }),
      ),
    );
    await expect(reader.execute("SELECT 1")).rejects.toThrow("CATALOGUE_SQL_FAILED");
    expect(reader.knownRowsRead).toBe(9);
    expect(reader.measurementStatus).toBe("partial");
  });

  it("reports unknown (not zero/complete) on timeout or abort", async () => {
    const hanging = vi.fn().mockImplementation(
      (_url: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    const reader = meteredCatalogueReader("https://test.turso.io", "tok", hanging, {
      requestTimeoutMs: 50,
    });
    await expect(reader.execute("SELECT 1")).rejects.toThrow();
    expect(reader.unknownFailure).toBe(true);
    expect(reader.measurementStatus).toBe("unknown");
    expect(reader.knownRowsRead).toBe(0);
  });

  it("waitForSettled waits for all active ops and respects bounded deadline", async () => {
    const d = deferred<Response>();
    const reader = meteredCatalogueReader(
      "https://test.turso.io",
      "tok",
      vi.fn().mockReturnValue(d.promise),
    );
    const p = reader.execute("SELECT 1");
    const timedOut = await reader.waitForSettled(25);
    expect(timedOut.settled).toBe(false);
    expect(timedOut.measurementKnown).toBe(false);
    expect(timedOut.measurementStatus).toBe("unknown");
    expect(timedOut.inFlight).toBe(1);

    d.resolve(okResp(4));
    await p;
    const after = await reader.waitForSettled(100);
    expect(after.settled).toBe(true);
    expect(after.inFlight).toBe(0);
    expect(after.knownRowsRead).toBe(4);
    expect(after.measurementStatus).toBe("partial");
  });
});

describe("DBOPT-09/10/11 deferred usage reporting", () => {
  it("waits for settlement, deduplicates by requestId, and reports complete/partial/unknown", async () => {
    const d = deferred<Response>();
    const reader = meteredCatalogueReader(
      "https://test.turso.io",
      "tok",
      vi.fn().mockReturnValue(d.promise),
    );
    const exec = reader.execute("SELECT 1");
    const sent: any[] = [];
    const reportFetch = vi.fn().mockImplementation(async (_u, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response("ok", { status: 200 });
    });
    const dedupe = new Set<string>();
    const env = envFrom({
      CATALOGUE_ALERT_ENDPOINT: "https://usage.example",
      CATALOGUE_ALERT_SECRET: "secret-test-only",
    });
    const first = queueSettledOriginUsage({
      requestId: "req-12345678",
      action: "jobs",
      reader,
      env,
      fetcher: reportFetch,
      dedupeSet: dedupe,
    });
    // Duplicate logical request must be skipped.
    const dup = queueSettledOriginUsage({
      requestId: "req-12345678",
      action: "jobs",
      reader,
      env,
      fetcher: reportFetch,
      dedupeSet: dedupe,
    });
    expect(dup).toBeUndefined();
    expect(sent).toHaveLength(0);

    d.resolve(okResp(12));
    await exec;
    await first;
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      requestId: "req-12345678",
      action: "jobs",
      rowsRead: 12,
      measurement: "complete",
    });
  });

  it("handles reporter delivery failure truthfully without marking complete", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const reader = meteredCatalogueReader(
        "https://test.turso.io",
        "tok",
        vi.fn().mockResolvedValue(okResp(0)),
      );
      await reader.execute("SELECT 1");
      const ok = await queueSettledOriginUsage({
        requestId: "req-fail-0001",
        action: "jobs",
        reader,
        env: envFrom({
          CATALOGUE_ALERT_ENDPOINT: "https://usage.example",
          CATALOGUE_ALERT_SECRET: "secret-test-only",
        }),
        fetcher: vi.fn().mockResolvedValue(new Response("down", { status: 503 })),
        dedupeSet: new Set<string>(),
      });
      expect(ok).toBe(false);
      expect(errSpy).toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });
});

describe("DBOPT-09/10/11 FIFO writer serialization & poisoned-writer allowlist", () => {
  it("serializes concurrent execute/batch calls in strict FIFO order", async () => {
    const order: string[] = [];
    const d1 = deferred<Response>();
    const fetchMock = vi.fn().mockImplementation(async (_url, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const sql = body.requests[0].stmt.sql;
      order.push("start:" + sql);
      if (sql === "SELECT 1") await d1.promise;
      order.push("end:" + sql);
      return okResp(1, 0);
    });
    vi.stubGlobal("fetch", fetchMock);
    const db = meteredCatalogueWriter("http://localhost:18089", "");
    const p1 = db.execute("SELECT 1");
    const p2 = db.execute("SELECT 2");
    const p3 = db.batch([{ sql: "SELECT 3" }]);
    await new Promise((r) => setTimeout(r, 10));
    expect(order).toEqual(["start:SELECT 1"]);
    d1.resolve(okResp(1, 0));
    await Promise.all([p1, p2, p3]);
    expect(order).toEqual([
      "start:SELECT 1",
      "end:SELECT 1",
      "start:SELECT 2",
      "end:SELECT 2",
      "start:SELECT 3",
      "end:SELECT 3",
    ]);
  });

  it("prevents interleaving inside an active transaction and preserves baton ownership", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(okResp(1, 0, "baton-1"))
        .mockResolvedValueOnce(okResp(1, 0, "baton-1"))
        .mockResolvedValueOnce(okResp(1, 0)),
    );
    const db = meteredCatalogueWriter("http://localhost:18089", "");
    const tx = await db.transaction();
    await expect(db.execute("SELECT 99")).rejects.toThrow("TRANSACTION_IN_PROGRESS");
    await expect(db.recovery.readControlState()).rejects.toThrow(
      "RECOVERY_CONTROL_FORBIDDEN_IN_TRANSACTION",
    );
    await expect(tx.execute("SELECT 1")).resolves.toBeDefined();
    await expect(tx.commit()).resolves.toBeUndefined();
    expect(db.lastCommitStatus).toBe("confirmed");
    expect(db.inTransaction).toBe(false);
  });

  it("rejects already-queued ordinary operations after writer is poisoned, while allowing narrow recovery controls", async () => {
    const d1 = deferred<Response>();
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(d1.promise)
      .mockResolvedValueOnce(okResp(1, 0)) // rollback
      .mockResolvedValueOnce(okResp(1, 0)) // readControlState
      .mockResolvedValueOnce(okResp(1, 1)); // recordAbortState
    vi.stubGlobal("fetch", fetchMock);

    const db = meteredCatalogueWriter("http://localhost:18089", "");
    const p1 = db.execute("UPDATE public_jobs SET record_json='x' WHERE id='1'");
    const p2QueuedOrdinary = db.execute("UPDATE public_jobs SET record_json='y' WHERE id='2'");
    d1.resolve(new Response("err", { status: 500 }));
    await expect(p1).rejects.toThrow("CATALOGUE_WRITE_HTTP_500");
    await expect(p2QueuedOrdinary).rejects.toThrow("WRITER_AMBIGUOUS_STATE");
    expect(db.poisoned).toBe(true);
    expect(db.measurementKnown).toBe(false);
    // Arbitrary SQL disguised as ordinary op must still be blocked.
    await expect(
      db.execute("UPDATE catalogue_day1_control SET kill_switch=0 WHERE id=1"),
    ).rejects.toThrow("WRITER_AMBIGUOUS_STATE");
    // Only typed fixed-SQL recovery methods are permitted.
    await expect(db.recovery.rollback()).resolves.toBeDefined();
    expect(db.lastRollbackStatus).toBe("confirmed");
    await expect(db.recovery.readControlState()).resolves.toBeDefined();
    await expect(
      db.recovery.recordAbortState({ runId: "run-test-1", logJson: "{}" }),
    ).resolves.toBeDefined();
    // Recovery operations MUST NEVER clear the poisoned / unknown-usage latches.
    expect(db.poisoned).toBe(true);
    expect(db.measurementKnown).toBe(false);
  });

  it("serializes concurrent budget reservations so ceiling cannot be oversubscribed", async () => {
    const budget = new Day1Budget();
    budget.phase = DAY1[0].id;
    budget.used[budget.phase]!.reads = DAY1[0].reads - 10;
    let calls = 0;
    const raw = {
      rowsRead: 0,
      rowsWritten: 0,
      measurementKnown: true,
      execute: async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 15));
        raw.rowsRead += 5;
        return { rows: [] };
      },
      close: async () => {},
    };
    const db = guardedWriter(raw, budget);
    const [r1, r2] = await Promise.allSettled([
      db.execute("SELECT id FROM public_incremental_state WHERE id=1"),
      db.execute("SELECT id FROM public_incremental_state WHERE id=1"),
    ]);
    // First reserves 8 and consumes 5 (remaining = 5). Second needs 8 -> MUST be rejected!
    expect(r1.status).toBe("fulfilled");
    expect(r2.status).toBe("rejected");
    expect(calls).toBe(1);
    expect(raw.rowsRead).toBe(5);
  });
});
