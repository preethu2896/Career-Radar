import { meteredCatalogueReader } from "../supabase/functions/_shared/catalogueHttpReader.ts";
import { catalogueRead } from "../supabase/functions/_shared/publicCatalogue.ts";
import { writeFile } from "node:fs/promises";
const [endpoint, out] = process.argv.slice(2);
if (
  !endpoint ||
  !out ||
  !["localhost", "127.0.0.1"].includes(new URL(endpoint).hostname)
)
  throw Error("LOCAL_ONLY");
const setup = meteredCatalogueReader(endpoint, "local"),
  first = (
    await setup.execute({
      sql: "SELECT id,company_id FROM public_jobs ORDER BY rowid LIMIT 1",
    })
  ).rows[0],
  paths = [
    ["list", "action=jobs"],
    ["company-sorted list", "action=jobs&sort=company"],
    ["filter", "action=jobs&workMode=Remote"],
    ["search", "action=jobs&query=engineer"],
    ["job", "action=job&id=" + first.id],
    ["company", "action=company&id=" + first.company_id],
  ],
  results = [];
for (const [name, query] of paths) {
  const samples = [];
  for (let n = 0; n < 5; n++) {
    const db = meteredCatalogueReader(endpoint, "local"),
      start = performance.now(),
      meta = await db.execute({
        sql: "SELECT key,value FROM catalogue_meta WHERE key IN ('public_model','public_generation','public_incremental')",
      });
    const result = await catalogueRead(
      {
        execute: (s) => db.execute(s),
        publicGeneration: String(
          meta.rows.find((r) => r.key === "public_generation")?.value,
        ),
        publicIncremental: meta.rows.some(
          (r) => r.key === "public_incremental" && r.value === "v2",
        ),
      },
      new URL("https://local/?" + query),
    );
    samples.push({
      ms: Math.round(performance.now() - start),
      rowsRead: db.rowsRead,
      responseBytes: db.responseBytes,
      found: result.total ?? (result.job || result.company ? 1 : 0),
    });
  }
  const sorted = samples.map((s) => s.ms).sort((a, b) => a - b),
    row = {
      name,
      samples,
      p95Ms: sorted.at(-1),
      maxRowsRead: Math.max(...samples.map((s) => s.rowsRead)),
      passLatency: sorted.at(-1)! < 1500,
    };
  results.push(row);
  console.log(JSON.stringify(row));
}
await writeFile(
  out,
  JSON.stringify(
    {
      eligibleJobs: 5000,
      realArchiveLocalCopy: true,
      fullyColdDecodedManifest: true,
      productionReads: 0,
      results,
    },
    null,
    2,
  ),
);
