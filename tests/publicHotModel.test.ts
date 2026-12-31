import { it, expect, afterEach, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import {
  rebuildPublicCatalogue,
  expirePublicCatalogue,
} from "../supabase/functions/_shared/publicHotBuilder.js";
import { catalogueRead } from "../supabase/functions/_shared/publicCatalogue.js";
import { writeCatalogueSnapshot } from "../supabase/functions/_shared/catalogueWriter.js";
import { keysetPage } from "../supabase/functions/_shared/hotCursor.js";
import {
  summarizeReadLedger,
  deliverReadAlert,
  runReadAlerts,
} from "../supabase/functions/_shared/catalogueAlerts.js";
import { createCatalogueCachePurge } from "../server/catalogueCachePurge.js";
import { publicAssistantCatalogue } from "../server/publicAssistantCatalogue.js";
const open: DatabaseSync[] = [];
afterEach(() => {
  open.splice(0).forEach((db) => db.close());
  vi.unstubAllEnvs();
});
const clock = new Date("2026-12-03T05:47:20.536Z");
async function fixture(n = 65) {
  const db = new DatabaseSync(":memory:");
  open.push(db);
  db.exec(readFileSync("catalogue/schema.sql", "utf8"));
  const sql: string[] = [];
  const execute = async (s: any) => {
    sql.push(s.sql);
    return { rows: db.prepare(s.sql).all(...(s.args ?? [])) };
  };
  const adapter: any = {
    execute,
    batch: async (ss: any[]) => {
      for (const s of ss) await execute(s);
    },
    transaction: async () => {
      db.exec("BEGIN IMMEDIATE");
      return {
        execute,
        batch: adapter.batch,
        commit: async () => db.exec("COMMIT"),
        rollback: async () => db.exec("ROLLBACK"),
      };
    },
  };
  const source: any = {
    id: "s",
    company_id: "c",
    company_name: "Test employer",
    provider: "LEVER",
    board_slug: "test",
  };
  db.prepare(
    "INSERT INTO catalogue_companies(id,name,name_key,profile_path,record_json,added_at,country,city,industry)VALUES(?,?,?,?,?,?,?,?,?)",
  ).run(
    "c",
    "Test employer",
    "test employer",
    "/companies/c",
    JSON.stringify({
      id: "c",
      name: "Test employer",
      careerUrls: ["https://private.invalid/jobs"],
      founderEmail: "private@example.test",
      addedAt: clock.toISOString(),
    }),
    clock.toISOString(),
    "India",
    "Bengaluru",
    "Software",
  );
  db.prepare(
    "INSERT INTO catalogue_sources(id,provider,board_slug,company_id,official_url,last_success_at,next_due_at)VALUES(?,?,?,?,?,?,?)",
  ).run(
    "s",
    "LEVER",
    "test",
    "c",
    "https://private.invalid",
    clock.toISOString(),
    clock.toISOString(),
  );
  const jobs = Array.from({ length: n }, (_, i) => ({
    source_job_id: String(i),
    title: i % 2 ? "C++ Python Engineer" : "C# .NET internship",
    location: i % 2 ? "Bengaluru, India" : "London, UK",
    work_mode: i % 2 ? "Onsite" : "Remote",
    employment_type: i % 2 ? "Full-time" : "Internship",
    experience_requirement: i % 2 ? "2 years" : null,
    description:
      "Responsibilities\nBuild reliable software. Contact private@example.test at https://private.invalid/apply",
    skills: i % 2 ? ["C++", "Python"] : ["C#", ".NET"],
    source_url: "https://private.invalid/" + i,
    application_url: "https://private.invalid/" + i,
    published_at: clock.toISOString(),
  }));
  await writeCatalogueSnapshot(adapter, source, jobs, clock.toISOString());
  await rebuildPublicCatalogue(adapter, { now: clock });
  sql.length = 0;
  const read = (q: string, now = clock) =>
    catalogueRead(adapter, new URL("https://test/?" + q), now);
  return { db, adapter, read, sql, jobs, source };
}
it("serves only hot tables, exact FTS-prefix matches, compact lists and private-free companies", async () => {
  const f = await fixture();
  const result = await f.read("action=jobs&query=c%2B%2B&location=India");
  expect(result.total).toBe(32);
  expect(result.rows).toHaveLength(24);
  expect(result.rows[0]).not.toHaveProperty("description");
  expect(result.rows[0].application_url).toBeNull();
  const companies = await f.read(
    "action=companies&industry=Software&city=Bangalore",
  );
  expect(companies.total).toBe(1);
  expect(JSON.stringify(companies)).not.toContain("private@example");
  expect(companies.rows[0].careerUrls).toEqual([]);
  expect(
    f.sql.every((s) => !/\bcatalogue_(jobs|sources|companies)\b/.test(s)),
  ).toBe(true);
  for (const [q, fts] of [
    ["python", "python*"],
    ["c++", "cpp*"],
    ["c#", "csharp*"],
    [".net", "dotnet*"],
  ]) {
    const r = await f.read("action=jobs&query=" + encodeURIComponent(q!));
    const expected = f.db
      .prepare(
        "SELECT count(*) AS n FROM public_jobs_fts WHERE public_jobs_fts MATCH ?",
      )
      .get(fts!)!.n;
    expect(r.total).toBe(expected);
  }
  const details = await f.read("action=job&id=" + result.rows[0].id);
  expect(details.job.description).toContain("Responsibilities");
  expect(f.sql.at(-1)).toContain("public_job_details");
});
it("is idempotent, removes expired hot rows/companies, and never purges historical jobs", async () => {
  const f = await fixture(3),
    before = f.db.prepare("SELECT count(*) AS n FROM catalogue_jobs").get()!.n;
  await rebuildPublicCatalogue(f.adapter, { now: clock });
  expect((await f.read("action=jobs")).total).toBe(3);
  expect(
    f.db.prepare("SELECT count(*) AS n FROM public_job_details").get()!.n,
  ).toBe(3);
  const later = new Date(+clock + 73 * 3600000);
  expect((await f.read("action=jobs", later)).total).toBe(0);
  expect((await f.read("action=companies", later)).total).toBe(0);
  expect((await f.read("action=company&id=c", later)).company).toBeNull();
  await expirePublicCatalogue(f.adapter, later);
  expect(f.db.prepare("SELECT count(*) AS n FROM public_jobs").get()!.n).toBe(
    0,
  );
  expect(
    f.db.prepare("SELECT count(*) AS n FROM catalogue_jobs").get()!.n,
  ).toBe(before);
});
it("refreshes the hot source after ingest and rejects forged or over-depth cursors and offsets", async () => {
  const f = await fixture();
  let p = new URLSearchParams("action=jobs&limit=3"),
    page: any;
  for (let i = 1; i <= 20; i++) {
    page = await f.read(p.toString());
    expect(page.rows).toHaveLength(3);
    if (i < 20) p.set("cursor", page.nextCursor);
  }
  expect(page.nextCursor).toBeNull();
  await expect(f.read("action=jobs&offset=24")).rejects.toThrow(
    "INVALID_QUERY",
  );
  await expect(f.read("action=companies&offset=1000000")).rejects.toThrow(
    "INVALID_QUERY",
  );
  await expect(f.read("action=jobs&cursor=forged")).rejects.toThrow(
    "INVALID_QUERY",
  );
  const a = await f.read("action=jobs");
  await writeCatalogueSnapshot(
    f.adapter,
    f.source,
    f.jobs.slice(0, 2),
    clock.toISOString(),
  );
  expect((await f.read("action=jobs")).total).toBe(2);
  await expect(
    f.read("action=jobs&cursor=" + encodeURIComponent(a.nextCursor)),
  ).rejects.toThrow();
  expect(
    f.db.prepare("SELECT count(*) AS n FROM catalogue_jobs").get()!.n,
  ).toBe(65);
});
it("binds signed cursors to query and generation, and stops precisely at page 20", async () => {
  const ids = Array.from({ length: 100 }, (_, i) => i + 1),
    p = new URLSearchParams("action=jobs&limit=3");
  const first = await keysetPage(ids, p, "g", "private-key");
  p.set("cursor", first.nextCursor!);
  expect((await keysetPage(ids, p, "g", "private-key")).ids).toEqual([4, 5, 6]);
  p.set("query", "different");
  await expect(keysetPage(ids, p, "g", "private-key")).rejects.toThrow(
    "INVALID_QUERY",
  );
});
it("delivers warning/critical/95% once per month, with top endpoints and Telegram-first/Resend fallback", async () => {
  const entries = [
      {
        at: clock.toISOString(),
        rowsRead: 250,
        action: "jobs",
        requestId: "a",
      },
      {
        at: clock.toISOString(),
        rowsRead: 250,
        action: "jobs",
        requestId: "a",
      },
      { at: clock.toISOString(), rowsRead: 150, action: "job" },
      { at: clock.toISOString(), rowsRead: 75, action: "company" },
    ],
    s = summarizeReadLedger(entries, "2026-12", 500);
  expect(s.percentage).toBe(95);
  expect(s.topEndpoints.map((e) => e.endpoint)).toEqual([
    "jobs",
    "job",
    "company",
  ]);
  const send = vi.fn(async () => "telegram");
  const delivered = await runReadAlerts(s, [], send);
  expect(delivered.map((d) => d.threshold)).toEqual([50, 80, 95]);
  expect(await runReadAlerts(s, [50, 80, 95], send)).toEqual([]);
  expect(send).toHaveBeenCalledTimes(3);
  const next = summarizeReadLedger(
    [{ at: "2027-01-01T00:00:00Z", rowsRead: 250, action: "jobs" }],
    "2027-01",
    500,
  );
  expect((await runReadAlerts(next, [], send)).map((d) => d.threshold)).toEqual(
    [50],
  );
  const fetcher: any = vi
    .fn()
    .mockResolvedValueOnce({ ok: false })
    .mockResolvedValueOnce({ ok: true });
  const env = {
    TELEGRAM_BOT_TOKEN: "not-a-real-token",
    TELEGRAM_CHAT_ID: "unit-test",
    RESEND_API_KEY: "not-a-real-key",
    ALERT_EMAIL_TO: "test@example.invalid",
  };
  expect(await deliverReadAlert(s, "test", env, fetcher)).toBe("resend");
  const body = JSON.parse(fetcher.mock.calls[1][1].body);
  expect(body.text).toContain("95.00%");
  expect(body.text).toContain("jobs: 250");
  expect(body.text).not.toContain("not-a-real");
  expect(() =>
    summarizeReadLedger(
      [{ at: clock.toISOString(), rowsRead: 1, measurement: "partial" }],
      "2026-12",
    ),
  ).toThrow("INCOMPLETE_USAGE_LEDGER");
});
it("authenticates tag purge, and production assistants use only the public API", async () => {
  vi.stubEnv("CATALOGUE_CACHE_PURGE_SECRET", "test-secret");
  const purge = vi.fn(async () => {}),
    handler = createCatalogueCachePurge(purge, async () => ({ ready: true }));
  const res: any = { setHeader: vi.fn(), end: vi.fn() };
  await handler(
    { method: "POST", headers: { authorization: "Bearer wrong" } } as any,
    res,
  );
  expect(res.statusCode).toBe(401);
  expect(purge).not.toHaveBeenCalled();
  await handler(
    { method: "POST", headers: { authorization: "Bearer test-secret" } } as any,
    res,
  );
  expect(res.statusCode).toBe(200);
  expect(purge).toHaveBeenCalledTimes(1);
  const fetcher: any = vi.fn(async () =>
      Response.json({
        rows: [{ id: "j", company_name: "Employer", skills: [] }],
        total: 1,
        nextCursor: null,
      }),
    ),
    mcp = publicAssistantCatalogue(
      "https://career.example",
      fetcher,
      () => +clock,
    );
  await mcp.search({ query: "Python" });
  expect(String(fetcher.mock.calls[0][0])).toContain("/api/catalogue?");
  expect(String(fetcher.mock.calls[0][0])).toContain("query=python");
  expect(fetcher.mock.calls[0][1].headers).not.toHaveProperty("authorization");
});

it("shares a decoded index only under the exact database generation, and refreshes after publication", async () => {
  const f = await fixture(65),
    scope = {};
  const generation = String(
    f.db
      .prepare("SELECT value FROM catalogue_meta WHERE key='public_generation'")
      .get()!.value,
  );
  const adapter = {
    ...f.adapter,
    cacheScope: scope,
    publicGeneration: generation,
  };
  f.sql.length = 0;
  await Promise.all([
    catalogueRead(
      adapter,
      new URL("https://test/?action=jobs&query=python"),
      clock,
    ),
    catalogueRead(
      adapter,
      new URL("https://test/?action=jobs&workMode=Remote"),
      clock,
    ),
  ]);
  expect(f.sql.filter((s) => s.includes("SELECT manifest"))).toHaveLength(1);
  await rebuildPublicCatalogue(f.adapter, { now: clock });
  adapter.publicGeneration = String(
    f.db
      .prepare("SELECT value FROM catalogue_meta WHERE key='public_generation'")
      .get()!.value,
  );
  await catalogueRead(adapter, new URL("https://test/?action=jobs"), clock);
  expect(f.sql.filter((s) => s.includes("SELECT manifest"))).toHaveLength(2);
});

it("does not match Indianapolis when filtering the country India", async () => {
  const f = await fixture(2);
  f.jobs[1]!.location = "Indianapolis, United States";
  await writeCatalogueSnapshot(
    f.adapter,
    f.source,
    f.jobs,
    clock.toISOString(),
  );
  expect((await f.read("action=jobs&location=India")).total).toBe(0);
  expect((await f.read("action=jobs&location=Indianapolis")).total).toBe(1);
});

it("supports the existing combined title, company, city and skill query contract", async () => {
 const f=await fixture(6);
 for(const query of ['engineer','Test employer','Bangalore','Bengaluru','Python','C++','Python Bangalore']){
  const page=await f.read('action=jobs&query='+encodeURIComponent(query));
  expect(page.total,query).toBeGreaterThan(0);
  expect(page.rows.every((row:any)=>row.application_url===null)).toBe(true);
 }
 const alias=await f.read('action=jobs&query=Bangalore'), canonical=await f.read('action=jobs&query=Bengaluru');
 expect(alias.total).toBe(canonical.total);
 const quick=await f.read('action=jobs&workMode=Remote&posted=1');
 expect(quick.total).toBe(3);expect(quick.rows.every((row:any)=>row.work_mode==='Remote')).toBe(true);
});
