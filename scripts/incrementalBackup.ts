import { DatabaseSync } from "node:sqlite";
import { readFile, writeFile, stat, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { expandPublicIndex } from "../supabase/functions/_shared/publicIndexCodec.ts";
import { HOT_SCHEMA } from "../supabase/functions/_shared/publicHotSchema.ts";
import { INCREMENTAL_SCHEMA } from "../supabase/functions/_shared/incrementalCatalogue.ts";
export const backupTables = [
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
export async function bootstrapBackupReplica(source: any, replica: string) {
  try {
    await stat(replica);
    throw Error("REPLICA_ALREADY_EXISTS");
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
  }
  await mkdir(dirname(replica), { recursive: true });
  const db = new DatabaseSync(replica);
  db.exec(HOT_SCHEMA);
  for (const sql of INCREMENTAL_SCHEMA) db.exec(sql);
  db.exec(
    "CREATE TABLE IF NOT EXISTS catalogue_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);CREATE TABLE backup_cursor(id INTEGER PRIMARY KEY,seq INTEGER NOT NULL,last_day TEXT)",
  );
  let seq = 0;
  try {
    await source.execute({ sql: "BEGIN" });
    db.exec("BEGIN");
    for (const table of backupTables) {
      let after: any =
        table === "public_sets" || table === "public_source_checkpoints"
          ? ""
          : 0;
      const k =
        table === "public_sets"
          ? "key"
          : table === "public_source_checkpoints"
            ? "id"
            : "rowid";
      while (true) {
        const r = await source.execute({
          sql: `SELECT ${k === "rowid" ? "rowid AS __rowid," : ""}* FROM ${table} WHERE ${k}>?${table === "catalogue_meta" ? " AND key GLOB 'public_*'" : ""} ORDER BY ${k} LIMIT 250`,
          args: [after],
        });
        for (const row of r.rows) {
          const { __rowid, ...record } = row,
            keys = Object.keys(record);
          if (__rowid !== undefined && table !== "catalogue_meta") {
            record.rowid = __rowid;
            keys.unshift("rowid");
          }
          db.prepare(
            `INSERT INTO ${table}(${keys.join(",")})VALUES(${keys.map(() => "?").join(",")})`,
          ).run(...keys.map((k) => record[k]));
        }
        if (r.rows.length < 250) break;
        after = r.rows.at(-1)[k === "rowid" ? "__rowid" : k];
      }
    }
    seq = Number(
      (
        await source.execute({
          sql: "SELECT coalesce(max(seq),0) AS seq FROM public_change_log",
        })
      ).rows[0].seq,
    );
    db.prepare("INSERT INTO backup_cursor(id,seq)VALUES(1,?)").run(seq);
    db.exec("COMMIT");
    await source.execute({ sql: "COMMIT" });
    return { bootstrap: true, seq, scheduled: false };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
      await source.execute({ sql: "ROLLBACK" });
    } catch {}
    throw e;
  } finally {
    db.close();
  }
}
export async function dailyIncrementalBackup(
  source: any,
  replica: string,
  output: string,
  day = new Date().toISOString().slice(0, 10),
) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error("INVALID_BACKUP_DAY");
  try {
    const bytes = await readFile(output);
    if (
      createHash("sha256").update(bytes).digest("hex") !==
      (await readFile(output + ".sha256", "utf8")).trim()
    )
      throw Error("EXISTING_DAILY_BACKUP_CHECKSUM_FAILED");
    return { alreadyBackedUp: true, day, sourceQueries: 0 };
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
  }
  try {
    await stat(replica);
  } catch {
    throw Error("EXPLICIT_BACKUP_BOOTSTRAP_REQUIRED");
  }
  const db = new DatabaseSync(replica);
  const cols = db
    .prepare("PRAGMA table_info(public_incremental_runtime)")
    .all();
  for (const name of ["packed_clocks", "pending_clocks"])
    if (!cols.some((c) => c.name === name))
      db.exec(
        `ALTER TABLE public_incremental_runtime ADD COLUMN ${name} TEXT NOT NULL DEFAULT '{}'`,
      );
  let sourceTransaction = false;
  try {
    await source.execute({ sql: "BEGIN" });
    sourceTransaction = true;
    const runtime = (
      await source.execute({
        sql: "SELECT pending_purge FROM public_incremental_runtime WHERE id=1",
      })
    ).rows[0];
    if (
      runtime?.pending_purge ||
      (
        await source.execute({
          sql: "SELECT id FROM public_pending_jobs LIMIT 1",
        })
      ).rows.length
    )
      throw Error("BACKUP_REQUIRES_FINALIZED_CYCLE");
    let seq = Number(
        db.prepare("SELECT seq FROM backup_cursor WHERE id=1").get()!.seq,
      ),
      bytesRead = 0;
    const patches: any[] = [];
    while (true) {
      const rows = (
        await source.execute({
          sql: "SELECT seq,patch FROM public_change_log WHERE seq>? ORDER BY seq LIMIT 50",
          args: [seq],
        })
      ).rows;
      for (const row of rows) {
        bytesRead += String(row.patch).length;
        if (bytesRead > 128 * 1024 * 1024)
          throw Error("DAILY_DELTA_TOO_LARGE_REVIEW_REQUIRED");
        patches.push(row);
        seq = Number(row.seq);
      }
      if (rows.length < 50) break;
    }
    await source.execute({ sql: "COMMIT" });
    sourceTransaction = false;
    // Replay after releasing the source read transaction: local FTS work cannot
    // expire a remote HTTP baton, and only a consistent finalized cut is copied.
    db.exec("BEGIN");
    for (const row of patches)
      for (const statement of JSON.parse(await expandPublicIndex(row.patch))) {
        if (
          !/^(INSERT INTO|UPDATE|DELETE FROM) (public_[a-z_]+|catalogue_meta)\b/i.test(
            statement.sql,
          ) ||
          /\bcatalogue_(jobs|sources|companies)\b/i.test(statement.sql)
        )
          throw Error("UNSAFE_BACKUP_PATCH");
        db.prepare(statement.sql).run(...(statement.args ?? []));
      }
    db.prepare("UPDATE backup_cursor SET seq=?,last_day=? WHERE id=1").run(
      seq,
      day,
    );
    db.exec("COMMIT");
    if (db.prepare("PRAGMA integrity_check").get()!.integrity_check !== "ok")
      throw Error("REPLICA_INTEGRITY_FAILED");
    const lines = [
        JSON.stringify({
          version: 1,
          kind: "eligible-hot-only",
          at: day + "T00:00:00Z",
          incrementalCursor: seq,
        }),
      ],
      counts: Record<string, number> = {};
    for (const table of backupTables) {
      const without =
        table === "public_sets" || table === "public_source_checkpoints";
      const rows = db
        .prepare(`SELECT ${without ? "" : "rowid AS __rowid,"}* FROM ${table}`)
        .all();
      counts[table] = rows.length;
      for (const row of rows) lines.push(JSON.stringify({ table, row }));
    }
    const bytes = gzipSync(lines.join("\n") + "\n"),
      checksum = createHash("sha256").update(bytes).digest("hex");
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, bytes, { mode: 0o600 });
    await writeFile(output + ".sha256", checksum + "\n", { mode: 0o600 });
    return {
      day,
      patches: patches.length,
      seq,
      bytes: bytes.length,
      checksum,
      counts,
      hotOnly: true,
      sourceFullScan: false,
    };
  } catch (e) {
    try {
      db.exec("ROLLBACK");
    } catch {}
    if (sourceTransaction)
      try {
        await source.execute({ sql: "ROLLBACK" });
      } catch {}
    throw e;
  } finally {
    db.close();
  }
}

export async function restoreBackupReplica(backup: string, replica: string) {
  const bytes = await readFile(backup),
    checksum = createHash("sha256").update(bytes).digest("hex");
  if (checksum !== (await readFile(backup + ".sha256", "utf8")).trim())
    throw Error("BACKUP_CHECKSUM_FAILED");
  const lines = gunzipSync(bytes)
      .toString()
      .split("\n")
      .filter(Boolean)
      .map((s) => JSON.parse(s)),
    header = lines.shift();
  if (header.version !== 1 || !Number.isSafeInteger(header.incrementalCursor))
    throw Error("INCREMENTAL_CURSOR_REQUIRED");
  try {
    await stat(replica);
    throw Error("REPLICA_ALREADY_EXISTS");
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
  }
  await mkdir(dirname(replica), { recursive: true });
  const db = new DatabaseSync(replica);
  try {
    db.exec(HOT_SCHEMA);
    for (const sql of INCREMENTAL_SCHEMA) db.exec(sql);
    db.exec(
      "CREATE TABLE IF NOT EXISTS catalogue_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);CREATE TABLE backup_cursor(id INTEGER PRIMARY KEY,seq INTEGER NOT NULL,last_day TEXT);BEGIN",
    );
    for (const { table, row } of lines) {
      if (!backupTables.includes(table)) throw Error("INVALID_BACKUP_TABLE");
      const { __rowid, ...record } = row;
      const keys = Object.keys(record);
      if (keys.some((k) => !/^[_a-z0-9]+$/i.test(k)))
        throw Error("INVALID_BACKUP_COLUMN");
      if (__rowid !== undefined && table !== "catalogue_meta") {
        keys.unshift("rowid");
        record.rowid = __rowid;
      }
      db.prepare(
        `INSERT INTO ${table}(${keys.join(",")})VALUES(${keys.map(() => "?").join(",")})`,
      ).run(...keys.map((k) => record[k]));
    }
    db.prepare("INSERT INTO backup_cursor(id,seq,last_day)VALUES(1,?,?)").run(
      header.incrementalCursor,
      header.at.slice(0, 10),
    );
    db.exec("COMMIT");
    if (db.prepare("PRAGMA integrity_check").get()!.integrity_check !== "ok")
      throw Error("RESTORE_INTEGRITY_FAILED");
    return {
      restored: true,
      seq: header.incrementalCursor,
      checksum,
      sourceDatabaseReads: 0,
    };
  } finally {
    db.close();
  }
}
