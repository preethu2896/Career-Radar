import { readFile, writeFile } from "node:fs/promises";
import { localHrana } from "./localHrana.ts";
import { collectFeed } from "../supabase/functions/_shared/jobFeeds.ts";
import {
  ingestIncrementalSource,
  finalizeIncremental,
} from "../supabase/functions/_shared/incrementalCatalogue.ts";
const [endpoint, file, out] = process.argv.slice(2);
if (!endpoint || !file || !out) throw Error("LOCAL_ARGS_REQUIRED");
const source = JSON.parse(await readFile(file, "utf8")).selected[0].source,
  jobs = await collectFeed(source, fetch, new Date().toISOString(), 35000),
  changed = structuredClone(jobs);
changed[0]!.title += " (local benchmark only)";
const db = localHrana(endpoint),
  results = [];
for (const [name, feed] of [
  ["one existing raw job changed", changed],
  ["restore official feed unchanged title", jobs],
] as const) {
  const r = db.rowsRead,
    w = db.rowsWritten,
    t = Date.now(),
    result = await ingestIncrementalSource(db, source, feed);
  results.push({
    name,
    rowsRead: db.rowsRead - r,
    rowsWritten: db.rowsWritten - w,
    ms: Date.now() - t,
    result,
  });
  await finalizeIncremental(db);
}
await db.close();
await writeFile(
  out,
  JSON.stringify(
    {
      controlledLocalMetadataMutation: true,
      noProductionChanges: true,
      results,
    },
    null,
    2,
  ),
);
console.log(JSON.stringify(results));
