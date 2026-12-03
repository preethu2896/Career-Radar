import { jobTableScans } from "../supabase/functions/_shared/catalogueQueryPlans.ts";
import { shortJobSearchResult } from "../supabase/functions/_shared/catalogueSearch.ts";
import { meteredCatalogueReader } from "../supabase/functions/_shared/catalogueHttpReader.ts";
import { catalogueRead } from "../supabase/functions/_shared/publicCatalogue.ts";
import { writeFile } from "node:fs/promises";
const [endpoint, clock, output, expected] = process.argv.slice(2);
if (
  !endpoint ||
  !["127.0.0.1", "localhost"].includes(new URL(endpoint).hostname)
)
  throw Error("LOCALHOST_ONLY");
const now = new Date(clock ?? Date.now()),
  setup = meteredCatalogueReader(endpoint, "local");
const observedCount = Number(
  (await setup.execute({ sql: "SELECT count(*) AS n FROM public_jobs" }))
    .rows[0].n,
);
if (expected && observedCount !== Number(expected))
  throw Error("SCENARIO_COUNT_MISMATCH");
const ids = (
  await setup.execute({
    sql: "SELECT j.id,j.company_id,j.company_slug,j.role_slug,c.profile_path FROM public_jobs j JOIN public_companies c ON c.id=j.company_id LIMIT 24",
  })
).rows;
const stale = (
  await setup.execute({
    sql: "SELECT id FROM catalogue_jobs WHERE rowid>100000 LIMIT 1",
  })
).rows[0];
const first = await catalogueRead(
  setup,
  new URL("https://local.invalid/?action=jobs&limit=3"),
  now,
);
const queries = [
  ["list checked", "action=jobs"],
  ["list posted", "action=jobs&sort=posted"],
  ["list company sort", "action=jobs&sort=company"],
  [
    "page 2",
    "action=jobs&limit=3" +
      (first.nextCursor
        ? "&cursor=" + encodeURIComponent(first.nextCursor)
        : ""),
  ],
  ["deep 10000", "action=jobs&offset=10000"],
  ["deep 1000000", "action=jobs&offset=1000000"],
  ...["Remote", "Onsite", "Hybrid"].map((w) => [
    "workplace " + w,
    "action=jobs&workMode=" + w,
  ]),
  ...["internship", "freshers"].map((e) => [
    "experience " + e,
    "action=jobs&experience=" + e,
  ]),
  ...["India", "Bengaluru", "London"].map((l) => [
    "location " + l,
    "action=jobs&location=" + l,
  ]),
  ["combo", "action=jobs&location=India&workMode=Remote&experience=freshers"],
  ["company filter", "action=jobs&company=SpaceX"],
  ["company ID filter", "action=jobs&companyId=" + ids[0]?.company_id],
  ...[
    "python",
    "engineer",
    "software",
    "a",
    "c++",
    "c#",
    ".net",
    "%",
    "_",
    "",
  ].map((q) => [
    "search " + (q || "empty"),
    "action=jobs&query=" + encodeURIComponent(q),
  ]),
  ["posted 24h", "action=jobs&posted=1"],
  ["companies recent", "action=companies"],
  ["companies name", "action=companies&sort=name"],
  ["companies search", "action=companies&query=space"],
  ["companies city", "action=companies&city=Bengaluru"],
  ["companies industry", "action=companies&industry=Software"],
  ["companies added", "action=companies&added=1"],
  ["companies deep", "action=companies&offset=10000"],
  ["company detail ID", "action=company&id=" + ids[0]?.company_id],
  [
    "company detail path",
    "action=company&path=" + encodeURIComponent(ids[0]?.profile_path ?? ""),
  ],
  ["job detail ID", "action=job&id=" + ids[0]?.id],
  ["stale job detail", "action=job&id=" + stale?.id],
  ["facets", "action=facets"],
  ["company facets", "action=company_facets"],
  ["company count", "action=counts"],
  [
    "company activity",
    "action=company_activity&ids=" +
      encodeURIComponent(
        JSON.stringify(ids.slice(0, 12).map((j) => j.company_id)),
      ),
  ],
];
queries.push(
  [
    "job detail slugs",
    "action=job&company=" +
      encodeURIComponent(ids[0]?.company_slug ?? "") +
      "&role=" +
      encodeURIComponent(ids[0]?.role_slug ?? ""),
  ],
  [
    "internship + workplace",
    "action=jobs&experience=internship&workMode=Remote",
  ],
  ["fresher + workplace", "action=jobs&experience=freshers&workMode=Onsite"],
  [
    "company + exclude",
    "action=jobs&companyId=" + ids[0]?.company_id + "&exclude=" + ids[0]?.id,
  ],
  ["posted 7d", "action=jobs&posted=7"],
  ["posted 30d", "action=jobs&posted=30"],
  [
    "companies combo",
    "action=companies&query=software&city=Bengaluru&industry=Software",
  ],
);
const results = [];
for (const [name, query] of queries) {
  console.log(JSON.stringify({ starting: name }));
  const raw = meteredCatalogueReader(endpoint, "local"),
    plans: any[] = [];
  let actualReads = 0,
    readBytes = 0;
  const baseScans: string[] = [];
  const adapter = {
    publicGeneration: undefined as string | undefined,
    publicIncremental: false,
    dailyCounts: true,
    filterCounts: true,
    searchAliases: true,
    execute: async (s: any) => {
      const plan = await raw.execute({
        sql: "EXPLAIN QUERY PLAN " + s.sql,
        args: s.args,
      });
      plans.push(...plan.rows.map((r: any) => r.detail));
      baseScans.push(
        ...jobTableScans(s.sql, plan.rows),
        ...plan.rows
          .map((r: any) => String(r.detail))
          .filter((d) => /^SCAN public_jobs(?:\s|$)/i.test(d)),
      );
      const beforeBytes = raw.responseBytes;
      const result = await raw.execute(s);
      readBytes += raw.responseBytes - beforeBytes;
      actualReads += result.rowsRead;
      return result;
    },
  };
  const start = performance.now();
  try {
    const metadata = shortJobSearchResult(
      new URL("https://local.invalid/?" + query),
    )
      ? { rowsRead: 0 }
      : await raw.execute({
          sql: "SELECT key,value FROM catalogue_meta WHERE key IN ('public_model','public_generation','public_incremental')",
        });
    actualReads += metadata.rowsRead;
    adapter.publicGeneration = (metadata as any).rows?.find(
      (r: any) => r.key === "public_generation",
    )?.value;
    adapter.publicIncremental = !!(metadata as any).rows?.some(
      (r: any) => r.key === "public_incremental" && r.value === "v2",
    );
    const value: any = await catalogueRead(
      adapter,
      new URL("https://local.invalid/?" + query),
      now,
    );
    const scans = baseScans;
    const result = {
      name,
      query,
      rowsRead: actualReads,
      readBytes,
      ms: Math.round(performance.now() - start),
      rows: value.rows?.length ?? (value.job || value.company ? 1 : 0),
      total: value.total ?? null,
      scans,
      pass: actualReads <= 100 && !scans.length,
      staleHidden: name === "stale job detail" ? value.job === null : undefined,
      plans,
    };
    results.push(result);
    console.log(JSON.stringify({ ...result, plans: undefined }));
  } catch (e: any) {
    results.push({
      name,
      query,
      rowsRead: actualReads,
      readBytes,
      pass:
        ["deep 10000", "deep 1000000", "companies deep"].includes(name) &&
        e.message === "INVALID_QUERY" &&
        actualReads <= 100,
      rejected: e.message === "INVALID_QUERY",
      error: e.message,
      plans,
    });
  }
}
await writeFile(
  output!,
  JSON.stringify(
    {
      endpoint,
      eligibleJobs: observedCount,
      clock: now.toISOString(),
      metric:
        "libSQL HTTP rows_read, including request readiness metadata; EXPLAIN counters excluded",
      setupRowsRead: setup.rowsRead,
      results,
    },
    null,
    2,
  ),
);
if (results.some((r) => !r.pass)) process.exitCode = 2;
