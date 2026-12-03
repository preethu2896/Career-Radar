import { INCREMENTAL_SCHEMA } from "../supabase/functions/_shared/incrementalCatalogue.ts";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { readFile, stat, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { HOT_SCHEMA } from "../supabase/functions/_shared/publicHotSchema.ts";
const output = process.argv[2];
if (!output) throw Error("Local hot backup required");
const archive = await readFile(output),
  checksum = createHash("sha256").update(archive).digest("hex");
if (checksum !== (await readFile(output + ".sha256", "utf8")).trim())
  throw Error("CHECKSUM_MISMATCH");
const tables = [
  "public_jobs",
  "public_job_details",
  "public_companies",
  "public_sets",
  "public_catalogue_state",
  "public_rowid_sequence",
  "catalogue_meta",
  "public_incremental_state",
  "public_incremental_runtime",
  "public_source_checkpoints",
];
const lines = gunzipSync(archive)
    .toString()
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line)),
  header = lines.shift();
if (![1, 2].includes(header.version)) throw Error("INVALID_BACKUP_VERSION");
const counts: Record<string, number> = {};
if (header.version === 1)
  for (const r of lines) counts[r.table] = (counts[r.table] ?? 0) + 1;
else {
  if (header.kind !== "eligible-hot-sql-replay" || !header.complete)
    throw Error("INCOMPLETE_REPLAY");
  counts.public_jobs = header.expectedJobs;
  counts.public_companies = header.expectedCompanies;
}
// Restore into a NEW scratch file, never overwrite an existing DB.
const restored = output + ".restored-node24.sqlite";
try {
  await stat(restored);
  throw Error("RESTORE_TARGET_ALREADY_EXISTS");
} catch (e: any) {
  if (e.code !== "ENOENT") throw e;
}
const start = Date.now(),
  db = new DatabaseSync(restored);
try {
  db.exec(HOT_SCHEMA);
  for (const sql of INCREMENTAL_SCHEMA) db.exec(sql);
  db.exec(
    "CREATE TABLE IF NOT EXISTS catalogue_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL)",
  );
  db.exec("BEGIN");
  if (header.version === 2) {
    for (const statement of lines) {
      if (
        !/^(CREATE|ALTER|INSERT|UPDATE|DELETE)\b/i.test(statement.sql.trim()) ||
        /\bcatalogue_(jobs|sources|companies)\b/i.test(statement.sql)
      )
        throw Error("INVALID_REPLAY_MUTATION");
      db.prepare(statement.sql).run(...(statement.args ?? []));
    }
  } else
    for (const { table, row } of lines) {
      if (!tables.includes(table)) throw Error("INVALID_BACKUP_TABLE");
      const { __rowid, ...record } = row;
      const keys = Object.keys(record);
      if (__rowid !== undefined && table !== "catalogue_meta") {
        keys.unshift("rowid");
        record.rowid = __rowid;
      }
      db.prepare(
        `INSERT INTO ${table}(${keys.join(",")})VALUES(${keys.map(() => "?").join(",")})`,
      ).run(...keys.map((k) => record[k]));
    }
  for (const table of ["public_jobs_fts", "public_companies_fts"])
    db.exec(`INSERT INTO ${table}(${table})VALUES('rebuild')`);
  db.exec("COMMIT");
  if (db.prepare("PRAGMA integrity_check").get()!.integrity_check !== "ok")
    throw Error("RESTORE_INTEGRITY_FAILED");
  for (const [table, n] of Object.entries(counts))
    if (Number(db.prepare(`SELECT count(*) AS n FROM ${table}`).get()!.n) !== n)
      throw Error("RESTORE_COUNT_FAILED");
  if (
    Number(
      db
        .prepare(
          "SELECT count(*) AS n FROM public_jobs j LEFT JOIN public_job_details d ON d.id=j.id WHERE d.id IS NULL",
        )
        .get()!.n,
    )
  )
    throw Error("RESTORE_DETAILS_MISSING");
  if (
    db
      .prepare("SELECT name FROM sqlite_master WHERE name='catalogue_jobs'")
      .get()
  )
    throw Error("HISTORICAL_TABLE_IN_HOT_BACKUP");
} finally {
  db.close();
}
const report = {
  kind: "eligible-hot-only",
  counts,
  bytes: archive.length,
  checksum,
  restoreMs: Date.now() - start,
  restoredBytes: (await stat(restored)).size,
  sevenCopies: archive.length * 7,
  productionRequests: 0,
  restorePassed: true,
};
await writeFile(output + ".restore.json", JSON.stringify(report, null, 2), {
  mode: 0o600,
});
console.log(JSON.stringify(report));
