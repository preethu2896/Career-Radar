import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { localHrana } from "./localHrana.ts";
import { rebuildPublicCatalogue } from "../supabase/functions/_shared/publicHotBuilder.ts";
import {
  bootstrapIncrementalModel,
  registerIncrementalSource,
  ingestIncrementalSource,
  finalizeIncremental,
  drainPurgeOutbox,
} from "../supabase/functions/_shared/incrementalCatalogue.ts";
import { collectFeed } from "../supabase/functions/_shared/jobFeeds.ts";
const [endpoint, captured, output] = process.argv.slice(2);
if (!endpoint || !captured || !output) throw Error("LOCAL_ARGS_REQUIRED");
const data = JSON.parse(await readFile(captured, "utf8")),
  db = localHrana(endpoint),
  stages: any[] = [];
const add = (name: string, r: number, w: number, t: number, result: any) => {
  const stage = {
    name,
    rowsRead: db.rowsRead - r,
    rowsWritten: db.rowsWritten - w,
    ms: Date.now() - t,
    result,
  };
  stages.push(stage);
  console.log(JSON.stringify(stage));
};
async function stage(name: string, fn: () => Promise<any>) {
  const r = db.rowsRead,
    w = db.rowsWritten,
    t = Date.now();
  const result = await fn();
  add(name, r, w, t, result);
  await writeFile(
    output,
    JSON.stringify(
      { realOfficialFeeds: true, localOnly: true, productionReads: 0, stages },
      null,
      2,
    ),
  );
  return result;
}
await stage("explicit empty hot bootstrap", () => rebuildPublicCatalogue(db));
await stage("explicit incremental bootstrap", () =>
  bootstrapIncrementalModel(db),
);
for (const s of data.selected)
  await stage(s.source.provider + " explicit registration", () =>
    registerIncrementalSource(db, s.source.id),
  );
const server = createServer((req, res) => {
  res.end(JSON.stringify({ purged: true, localSimulation: true }));
});
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address() as any;
for (const cycle of [1, 2, 3]) {
  for (const s of data.selected) {
    let jobs = s.jobs;
    if (cycle === 2 || process.argv.includes("--refetch-first"))
      jobs = await stage(
        s.source.provider + " fetch cycle " + cycle,
        async () => {
          const j = await collectFeed(
            s.source,
            fetch,
            new Date().toISOString(),
            35000,
          );
          s.latest = j;
          return { jobs: j.length, provider: s.source.provider, dbReads: 0 };
        },
      ).then(() => s.latest);
    else
      stages.push({
        name: s.source.provider + " fetch cycle 1",
        rowsRead: 0,
        rowsWritten: 0,
        ms: s.fetchMs,
        result: { jobs: s.jobs.length, provider: s.source.provider },
      });
    await stage(s.source.provider + " diff/apply cycle " + cycle, () =>
      ingestIncrementalSource(db, s.source, jobs, new Date(), async () => {}),
    );
  }
  await stage("finalize cycle " + cycle, () => finalizeIncremental(db));
  await stage("purge cycle " + cycle, () =>
    drainPurgeOutbox(
      db,
      async () => {
        const r = await fetch("http://127.0.0.1:" + address.port, {
          method: "POST",
        });
        if (!r.ok) throw Error("PURGE_FAILED");
      },
      async () => {},
    ),
  );
}
await db.close();
await new Promise<void>((resolve) => server.close(() => resolve()));
