import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { recordUsage } from "../server/catalogueUsagePostgres.js";
const db = new PGlite();
beforeAll(async () => {
  await db.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;",
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/202612030001_catalogue_usage_ledger.sql",
      "utf8",
    ),
  );
}, 30000);
afterAll(() => db.close());
const month = new Date().toISOString().slice(0, 7),
  at = month + "-03T12:00:00Z";
const record = async (
  id: string,
  action: string,
  rows: number,
  partial = false,
  baseline = 0,
  cap = 1000,
) =>
  (
    await db.query<any>(
      "select public.record_catalogue_usage($1,$2,$3,$4,$5,$6,$7) as r",
      [id, at, action, rows, partial, baseline, cap],
    )
  ).rows[0].r;
it("counts duplicates once and atomically claims each reached threshold only once", async () => {
  const first = await record("rpc-origin-0001", "jobs", 500);
  expect(first.claims).toEqual([50]);
  expect((await record("rpc-origin-0001", "jobs", 500)).duplicate).toBe(true);
  expect((await record("rpc-origin-0001", "jobs", 500)).rowsRead).toBe(500);
  const second = await record("rpc-origin-0002", "company", 450);
  expect(second.rowsRead).toBe(950);
  expect(second.claims).toEqual([80, 95]);
  expect(second.topEndpoints.map((e: any) => e.endpoint)).toEqual([
    "jobs",
    "company",
  ]);
});
it("denies anonymous/authenticated reads and RPC execution", async () => {
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await expect(
      db.query("select * from public.catalogue_usage_events"),
    ).rejects.toThrow();
    await expect(record("unauthorized-0001", "jobs", 5)).rejects.toThrow();
    await db.exec("reset role");
  }
});
it("marks incomplete measurements instead of certifying an underestimated total", async () => {
  const r = await record("rpc-origin-0003", "jobs", 1, true);
  expect(r.incomplete).toBe(true);
  expect(r.claims).toEqual([0]);
  expect((await record("rpc-origin-0004", "jobs", 1, true)).claims).toEqual([]);
});
it("uses the private RPC and sends Telegram claims without placing secrets in the event body", async () => {
  const env = {
    CATALOGUE_USAGE_SUPABASE_URL: "https://private.example",
    CATALOGUE_USAGE_SUPABASE_SERVICE_KEY: "unit-not-a-real-key",
    TURSO_READ_BASELINE_MONTH: month,
    TURSO_READ_BASELINE: "0",
    TELEGRAM_BOT_TOKEN: "unit-not-a-real-bot",
    TELEGRAM_CHAT_ID: "unit-not-a-real-chat",
  } as any;
  const fetcher: any = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        month,
        rowsRead: 250000000,
        cap: 500000000,
        percentage: 50,
        topEndpoints: [{ endpoint: "jobs", rowsRead: 250000000 }],
        claims: [50],
        duplicate: false,
        incomplete: false,
      }),
    )
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  expect(
    (
      await recordUsage(
        {
          requestId: "rpc-origin-0005",
          at,
          action: "jobs",
          rowsRead: 250000000,
        },
        env,
        fetcher,
      )
    ).delivered,
  ).toEqual([{ threshold: 50, channel: "telegram", acknowledged: true }]);
  expect(fetcher.mock.calls[0][1].body).not.toContain("unit-not-a-real");
});
