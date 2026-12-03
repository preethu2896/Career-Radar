import { localHrana } from "./localHrana.ts";
import {
  bootstrapIncrementalModel,
  finalizeIncremental,
  queuePublicDelta,
  drainPurgeOutbox,
} from "../supabase/functions/_shared/incrementalCatalogue.ts";
import { expandPublicIndex } from "../supabase/functions/_shared/publicIndexCodec.ts";
import {
  bootstrapBackupReplica,
  dailyIncrementalBackup,
} from "./incrementalBackup.ts";
import { writeFile, mkdir } from "node:fs/promises";
const [endpoint, out] = process.argv.slice(2);
if (!endpoint || !out) throw Error("LOCAL_ENDPOINT_AND_OUTPUT_REQUIRED");
const db = localHrana(endpoint),
  stages: any[] = [];
await mkdir(out, { recursive: true });
async function stage(name: string, fn: () => Promise<any>) {
  const r = db.rowsRead,
    w = db.rowsWritten,
    t = Date.now();
  const result = await fn();
  const row = {
    name,
    rowsRead: db.rowsRead - r,
    rowsWritten: db.rowsWritten - w,
    ms: Date.now() - t,
    result,
  };
  stages.push(row);
  console.log(JSON.stringify(row));
  await writeFile(
    out + "/incremental-costs.json",
    JSON.stringify({ localOnly: true, productionReads: 0, stages }, null, 2),
  );
  return result;
}
if (
  !(
    await db.execute({
      sql: "SELECT id FROM public_incremental_state WHERE id=1",
    })
  ).rows.length
)
  await stage("explicit incremental bootstrap", () =>
    bootstrapIncrementalModel(db),
  );
try {
  await stage("backup replica bootstrap", () =>
    bootstrapBackupReplica(db, out + "/replica.sqlite"),
  );
} catch (e: any) {
  if (e.message !== "REPLICA_ALREADY_EXISTS") throw e;
}
await stage("daily backup baseline", () =>
  dailyIncrementalBackup(
    db,
    out + "/replica.sqlite",
    out + "/daily-2026-12-07.jsonl.gz",
    "2026-12-07",
  ),
);
await stage("recovery/initial drain (not unchanged)", () =>
  finalizeIncremental(db),
);
await stage("steady unchanged finalize", () => finalizeIncremental(db));
const readBundle = async () =>
  JSON.parse(
    await expandPublicIndex(
      (
        await db.execute({
          sql: "SELECT bundle FROM public_incremental_state WHERE id=1",
        })
      ).rows[0].bundle,
    ),
  );
for (const percent of [1, 10]) {
  const bundle = await readBundle(),
    jobs: any[] = Object.values(bundle.jobs),
    selected = jobs.slice(0, Math.floor((jobs.length * percent) / 100));
  await stage(percent + "% queue", async () => {
    for (const old of selected) {
      const entry = structuredClone(old);
      entry.record.title += " local measured change " + percent;
      entry.record.location =
        percent === 1 ? "Bengaluru, India" : "London, United Kingdom";
      entry.record.work_mode = percent === 1 ? "Remote" : "Onsite";
      entry.search += " measured" + percent + " " + entry.record.location;
      entry.hash += "-" + percent;
      await queuePublicDelta(db, { id: entry.record.id, entry });
    }
    return { changedExistingJobs: selected.length, noNewJobs: true };
  });
  await stage(percent + "% finalize", () => finalizeIncremental(db));
  await stage(percent + "% purge", () =>
    drainPurgeOutbox(
      db,
      async () => {},
      async () => {},
    ),
  );
  await stage(percent + "% daily incremental backup", () =>
    dailyIncrementalBackup(
      db,
      out + "/replica.sqlite",
      out +
        "/daily-" +
        (percent === 1 ? "2026-12-08" : "2026-12-09") +
        ".jsonl.gz",
      percent === 1 ? "2026-12-08" : "2026-12-09",
    ),
  );
}
await stage("unchanged finalize after changes", () => finalizeIncremental(db));
await stage("next-day unchanged backup", () =>
  dailyIncrementalBackup(
    db,
    out + "/replica.sqlite",
    out + "/daily-2026-12-10.jsonl.gz",
    "2026-12-10",
  ),
);
await stage("same-day backup rerun", () =>
  dailyIncrementalBackup(
    db,
    out + "/replica.sqlite",
    out + "/daily-2026-12-10.jsonl.gz",
    "2026-12-10",
  ),
);
await db.close();
