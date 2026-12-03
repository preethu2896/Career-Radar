import { localHrana } from "./localHrana.ts";
import {
  registerIncrementalSource,
  claimIncrementalSources,
} from "../supabase/functions/_shared/incrementalCatalogue.ts";
import { writeFile } from "node:fs/promises";
const [endpoint, output] = process.argv.slice(2);
if (!endpoint || !output) throw Error("LOCAL_ARGS_REQUIRED");
const db = localHrana(endpoint),
  ids = (
    await db.execute({
      sql: "SELECT id FROM catalogue_sources WHERE enabled=1 ORDER BY id LIMIT 200",
    })
  ).rows.map((r) => String(r.id)),
  results = [];
for (const n of [3, 10, 50, 200]) {
  for (const id of ids.slice(0, n)) await registerIncrementalSource(db, id);
  const beforeR = db.rowsRead,
    beforeW = db.rowsWritten,
    t = Date.now();
  let after = "",
    claims = 0,
    sources = 0;
  const lease = "local-claim-benchmark-" + n;
  while (true) {
    const r = await claimIncrementalSources(db, new Date(), lease, after);
    claims++;
    if (!r.rows.length) break;
    sources += r.rows.length;
    after = r.rows
      .map((r: any) => String(r.id))
      .sort()
      .at(-1)!;
  }
  const result = {
    registeredSources: n,
    claimedSources: sources,
    requests: claims,
    rowsRead: db.rowsRead - beforeR,
    rowsWritten: db.rowsWritten - beforeW,
    ms: Date.now() - t,
  };
  results.push(result);
  console.log(JSON.stringify(result));
  await db.execute({
    sql: "UPDATE catalogue_sources SET lease_owner=NULL,lease_expires_at=NULL WHERE lease_owner=?",
    args: [lease],
  });
}
await db.close();
await writeFile(
  output,
  JSON.stringify({ localOnly: true, productionReads: 0, results }, null, 2),
);
