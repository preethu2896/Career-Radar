import { meteredCatalogueReader } from "../supabase/functions/_shared/catalogueHttpReader.ts";
import { catalogueRead } from "../supabase/functions/_shared/publicCatalogue.ts";
const db = meteredCatalogueReader("http://127.0.0.1:18082", "local"),
  start = performance.now(),
  spans = [];
const execute = async (s: any) => {
  const t = performance.now(),
    r = await db.execute(s);
  spans.push({
    sql: typeof s === "string" ? s : s.sql,
    ms: Math.round(performance.now() - t),
    bytes: JSON.stringify(r).length,
  });
  return r;
};
const meta = await execute(
  "SELECT key,value FROM catalogue_meta WHERE key IN ('public_model','public_generation','public_incremental')",
);
const r = await catalogueRead(
  {
    execute,
    publicGeneration: meta.rows.find((r) => r.key === "public_generation")
      ?.value,
    publicIncremental: true,
  },
  new URL("https://test/?action=jobs"),
);
console.log(
  JSON.stringify({
    totalMs: Math.round(performance.now() - start),
    spans,
    rows: r.rows.length,
  }),
);
