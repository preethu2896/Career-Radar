import { DatabaseSync } from "node:sqlite";
import { readFile, writeFile, stat } from "node:fs/promises";
import { collectFeed } from "../supabase/functions/_shared/jobFeeds.ts";
const [archive, file, output] = process.argv.slice(2);
if (!archive || !file || !output) throw Error("LOCAL_PATHS_REQUIRED");
try {
  await stat(file);
  throw Error("TARGET_EXISTS");
} catch (e: any) {
  if (e.code !== "ENOENT") throw e;
}
const src = new DatabaseSync(archive, { readOnly: true }),
  selected: any[] = [],
  attempts: any[] = [];
for (const provider of ["LEVER", "GREENHOUSE", "ASHBY"]) {
  const candidates = src
    .prepare(
      "SELECT s.*,c.name AS company_name FROM catalogue_sources s JOIN catalogue_companies c ON c.id=s.company_id WHERE s.provider=? AND s.snapshot_count BETWEEN 3 AND 100 ORDER BY s.snapshot_count,s.id LIMIT 5",
    )
    .all(provider) as any[];
  let found = false;
  for (const row of candidates) {
    const at = new Date().toISOString(),
      t = Date.now();
    try {
      const source = {
        ...row,
        scope: "WORLDWIDE",
        source_urls: JSON.parse(row.source_urls),
        discovery_roots: JSON.parse(row.discovery_roots),
      };
      delete source.lease_owner;
      const jobs = await collectFeed(source, fetch, at, 35000);
      if (!jobs.length || jobs.length > 500)
        throw Error("FEED_SIZE_OUTSIDE_LOCAL_SCOPE");
      selected.push({ source, jobs, fetchedAt: at, fetchMs: Date.now() - t });
      attempts.push({
        provider,
        board: row.board_slug,
        success: true,
        jobs: jobs.length,
        ms: Date.now() - t,
      });
      found = true;
      break;
    } catch {
      attempts.push({
        provider,
        board: row.board_slug,
        success: false,
        ms: Date.now() - t,
      });
    }
  }
  if (!found) throw Error("NO_LIVE_SOURCE_AVAILABLE_" + provider);
}
const db = new DatabaseSync(file);
db.exec(await readFile("catalogue/schema.sql", "utf8"));
db.exec("BEGIN");
for (const v of selected) {
  for (const [table, id] of [
    ["catalogue_companies", v.source.company_id],
    ["catalogue_sources", v.source.id],
  ]) {
    const row = src.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id)!;
    const cols = db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .map((c) => String(c.name));
    db.prepare(
      `INSERT OR IGNORE INTO ${table}(${cols.join(",")})VALUES(${cols.map(() => "?").join(",")})`,
    ).run(...cols.map((c) => row[c]));
  }
}
db.exec("COMMIT");
db.close();
src.close();
await writeFile(output, JSON.stringify({ selected, attempts }), {
  mode: 0o600,
});
console.log(
  JSON.stringify({
    officialLiveSources: selected.map((s) => ({
      provider: s.source.provider,
      board: s.source.board_slug,
      jobs: s.jobs.length,
      fetchMs: s.fetchMs,
    })),
    attempts,
    productionReads: 0,
  }),
);
