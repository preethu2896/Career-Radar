import { jobTableScans } from "../supabase/functions/_shared/catalogueQueryPlans.ts";
import { shortJobSearchResult } from "../supabase/functions/_shared/catalogueSearch.ts";
import { meteredCatalogueReader } from "../supabase/functions/_shared/catalogueHttpReader.ts";
import { catalogueRead } from "../supabase/functions/_shared/publicCatalogue.ts";
import { writeFile } from "node:fs/promises";
const [endpoint, clock, output] = process.argv.slice(2);
if (
  !endpoint ||
  !["127.0.0.1", "localhost"].includes(new URL(endpoint).hostname)
)
  throw Error("LOCALHOST_ONLY");
const now = new Date(clock ?? Date.now()),
  setup = meteredCatalogueReader(endpoint, "local");
const ids = (
  await setup.execute({
    sql: "SELECT j.id,j.company_id,j.company_slug,j.role_slug,c.profile_path,s.last_success_at FROM catalogue_sources s INDEXED BY catalogue_sources_checked CROSS JOIN catalogue_jobs j INDEXED BY catalogue_job_source_order ON j.source_id=s.id JOIN catalogue_companies c ON c.id=j.company_id WHERE s.enabled=1 AND j.status='OPEN' AND s.last_success_at IS NOT NULL ORDER BY s.last_success_at DESC LIMIT 24",
  })
).rows;
const stale = (
  await setup.execute({
    sql: "SELECT j.id FROM catalogue_jobs j JOIN catalogue_sources s ON s.id=j.source_id WHERE s.last_success_at<? LIMIT 1",
    args: [new Date(now.getTime() - 72 * 3600000).toISOString()],
  })
).rows[0];
const queries = [
  ["list checked", "action=jobs"],
  ["list posted", "action=jobs&sort=posted"],
  ["list company sort", "action=jobs&sort=company"],
  ["page 2", "action=jobs&offset=24"],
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
  let actualReads = 0;
  const baseScans: string[] = [];
  const adapter = {
    dailyCounts: true,
    filterCounts: true,
    searchAliases: true,
    execute: async (s: any) => {
      const plan = await raw.execute({
        sql: "EXPLAIN QUERY PLAN " + s.sql,
        args: s.args,
      });
      plans.push(...plan.rows.map((r: any) => r.detail));
      baseScans.push(...jobTableScans(s.sql, plan.rows));
      const result = await raw.execute(s);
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
          sql: "SELECT key,value FROM catalogue_meta WHERE key IN ('import_state','read_model','filter_counts','search_aliases')",
        });
    actualReads += metadata.rowsRead;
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
      pass: false,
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
