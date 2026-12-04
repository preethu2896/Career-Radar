import { afterEach, expect, it, vi } from "vitest";
import { meteredCatalogueWriter } from "../supabase/functions/_shared/catalogueWriteTransport.js";
afterEach(() => vi.unstubAllGlobals());
const ok = (read: unknown = 1, written: unknown = 0) => ({
  type: "ok",
  response: {
    result: { rows_read: read, rows_written: written, rows: [], cols: [] },
  },
});
const mock = (results: unknown[]) =>
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ results })));
it("records exact counters for a successful response", async () => {
  mock([ok(3, 2)]);
  const db = meteredCatalogueWriter("http://localhost:18089", "");
  await db.execute("SELECT 1");
  expect(db.rowsRead).toBe(3);
  expect(db.rowsWritten).toBe(2);
  expect(db.measurementKnown).toBe(true);
});
it("fails closed for a null counter instead of treating it as zero", async () => {
  mock([ok(null)]);
  const db = meteredCatalogueWriter("http://localhost:18089", "");
  await expect(db.execute("SELECT 1")).rejects.toThrow("COUNTER_UNAVAILABLE");
  expect(db.measurementKnown).toBe(false);
  expect(db.lastFailure).toEqual({
    kind: "counters",
    code: "COUNTER_UNAVAILABLE",
  });
});
it("preserves only the safe first provider error code", async () => {
  mock([
    {
      type: "error",
      error: {
        code: "TRANSACTION_TIMEOUT",
        message: "private contents must never enter the log",
      },
    },
  ]);
  const db = meteredCatalogueWriter("http://localhost:18089", "");
  await expect(db.execute("SELECT 1")).rejects.toThrow("TRANSACTION_TIMEOUT");
  expect(db.lastFailure).toEqual({ kind: "sql", code: "TRANSACTION_TIMEOUT" });
  expect(JSON.stringify(db.lastFailure)).not.toContain("private");
});
it("never retries a quota failure", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response("private text", { status: 429 })),
  );
  const db = meteredCatalogueWriter("http://localhost:18089", "");
  await expect(db.execute("SELECT 1")).rejects.toThrow("HTTP_429");
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(db.measurementKnown).toBe(false);
  expect(db.lastFailure).toEqual({
    kind: "http",
    code: "CATALOGUE_WRITE_HTTP_429",
  });
});
it("rejects missing results and records a partial batch honestly", async () => {
  mock([ok(5), ok(undefined)]);
  const db = meteredCatalogueWriter("http://localhost:18089", "");
  await expect(
    db.batch([{ sql: "SELECT 1" }, { sql: "SELECT 1" }, { sql: "SELECT 1" }]),
  ).rejects.toThrow("MISSING_STATEMENT_RESULTS");
  expect(db.measurementKnown).toBe(false);
});
