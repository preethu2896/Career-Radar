import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import autocannon from "autocannon";
import { createCatalogueProxy } from "../server/catalogueProxy.ts";
import { catalogueRead } from "../supabase/functions/_shared/publicCatalogue.ts";
import { meteredCatalogueReader } from "../supabase/functions/_shared/catalogueHttpReader.ts";
import { publicCatalogueView } from "../supabase/functions/_shared/catalogueVisibility.ts";
const [endpoint, clock, snapshotFile, output] = process.argv.slice(2);
if (!endpoint || new URL(endpoint).hostname !== "127.0.0.1")
  throw Error("LOCALHOST_ONLY");
const now = new Date(clock!),
  setup = meteredCatalogueReader(endpoint, "local");
const liveIds = (
  await setup.execute({
    sql: "SELECT id,company_id FROM public_jobs ORDER BY rowid LIMIT 2",
  })
).rows;
if (liveIds.length !== 2) throw Error("AT_LEAST_TWO_ELIGIBLE_JOBS_REQUIRED");
const list = [
  "",
  "workMode=Remote",
  "workMode=Onsite",
  "workMode=Hybrid",
  "experience=internship",
  "experience=freshers",
  "location=India",
  "location=Bengaluru",
  "location=London",
  "sort=posted",
  "sort=company",
  "location=India&workMode=Remote",
];
const paths = [
  ...list.map((q) => "/api/catalogue?action=jobs&" + q),
  ...["python", "engineer", "software", "manager", "intern"].map(
    (q) => "/api/catalogue?action=jobs&query=" + q,
  ),
  ...liveIds.map((j: any) => "/api/catalogue?action=job&id=" + j.id),
  "/api/catalogue?action=company&id=" + liveIds[0]?.company_id,
];
let received = 0,
  cacheHits = 0,
  activeUpstreams = 0;
const actualMix: any = { listFilter: 0, search: 0, job: 0, company: 0 };
let sqlReads = 0,
  originRequests = 0,
  unknown = 0;
const origin: any[] = [],
  scope = {};
process.env.VITE_PUBLIC_CATALOGUE_URL =
  "https://local-load.supabase.co/functions/v1/catalogue";
const handler = createCatalogueProxy({
  localCache: true,
  requireUsageEvidence: false,
  fallback: async () => {
    throw Error("FALLBACK_DISABLED_FOR_LOAD_MEASUREMENT");
  },
  fetcher: async (input: any) => {
    originRequests++;
    activeUpstreams++;
    const url = new URL(input),
      db = meteredCatalogueReader(endpoint, "local");
    let failure;
    try {
      const metadata = await db.execute({
        sql: "SELECT key,value FROM catalogue_meta WHERE key IN ('public_model','public_generation')",
      });
      const value = await catalogueRead(
        {
          execute: (s: any) => db.execute(s),
          cacheScope: scope,
          publicGeneration: metadata.rows.find(
            (r) => r.key === "public_generation",
          )?.value,
          dailyCounts: true,
          filterCounts: true,
          searchAliases: true,
        },
        url,
        now,
      );
      return new Response(JSON.stringify(publicCatalogueView(value)), {
        headers: {
          "content-type": "application/json",
          "x-catalogue-rows-read": String(db.rowsRead),
        },
      });
    } catch (e: any) {
      failure = e.message;
      unknown++;
      return new Response(JSON.stringify({ error: "local query failed" }), {
        status: 503,
        headers: { "x-catalogue-rows-read": String(db.rowsRead) },
      });
    } finally {
      activeUpstreams--;
      sqlReads += db.rowsRead;
      origin.push({
        query: url.searchParams.toString(),
        rowsRead: db.rowsRead,
        error: failure,
      });
    }
  },
});
const server = createServer((req, res) => {
  received++;
  const url = new URL(req.url ?? "/", "http://local"),
    action = url.searchParams.get("action");
  actualMix[
    action === "job"
      ? "job"
      : action === "company"
        ? "company"
        : url.searchParams.get("query")
          ? "search"
          : "listFilter"
  ]++;
  res.once("finish", () => {
    if (res.getHeader("X-Catalogue-Cache") === "HIT") cacheHits++;
  });
  void handler(req, res);
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = (server.address() as any).port;
const timings: number[] = [];
let nextPath = 0;
const stats: any = await new Promise((resolve, reject) => {
  const run = autocannon(
    {
      url: "http://127.0.0.1:" + port,
      connections: 20,
      duration: 30,
      timeout: 10,
      requests: [
        {
          method: "GET",
          path: paths[0],
          setupRequest: (req: any) => {
            req.path = paths[nextPath++ % paths.length];
            return req;
          },
        },
      ],
    },
    (error: any, result: any) => (error ? reject(error) : resolve(result)),
  );
  run.on("response", (_client: any, _status: any, _bytes: any, time: number) =>
    timings.push(time),
  );
});
server.close();
const drainDeadline = Date.now() + 25000;
while (activeUpstreams && Date.now() < drainDeadline)
  await new Promise((resolve) => setTimeout(resolve, 100));
unknown += activeUpstreams;
timings.sort((a, b) => a - b);
const requests = stats.requests.total,
  hitRatio = cacheHits / received,
  measuredMonthly = (sqlReads / requests) * 300000;
const hourlyRefreshMonthly = sqlReads * 2 * 30;
const projection = Math.max(measuredMonthly, hourlyRefreshMonthly);
const report = {
  scenarioClock: clock,
  setupRowsRead: setup.rowsRead,
  mix: { listFilter: 60, search: 25, job: 10, company: 5 },
  requests,
  connections: 20,
  received,
  actualMix,
  cacheHits,
  p95Ms: timings[Math.ceil(timings.length * 0.95) - 1],
  errors: stats.errors,
  timeouts: stats.timeouts,
  non2xx: stats.non2xx,
  originRequests,
  cacheHitRatio: hitRatio,
  rowsRead: sqlReads,
  rowsReadPerRequest: sqlReads / requests,
  uncachedRowsReadPerOrigin: sqlReads / originRequests,
  unknownQueries: unknown,
  monthlyRequests: 300000,
  measuredShortRunMonthlyReads: measuredMonthly,
  twelveHourWorkingSetRefreshMonthlyReads: hourlyRefreshMonthly,
  projectedMonthlyReads: unknown ? null : projection,
  projectedMonthlyLowerBound: projection,
  monthlyCap: 500000000,
  passBudget: unknown === 0 && projection < 125000000,
  passCache: hitRatio > 0.9,
  passReliability: !stats.errors && !stats.non2xx && !unknown,
  projectionCaveat:
    "Conservative 12-hour refresh of this exact 20-route shared working set. More unique searches or profiles can cost more. Short-run warm hits alone do not prove a monthly budget.",
  origin,
};
await writeFile(output!, JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, origin: undefined }));
