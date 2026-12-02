import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile, mkdir, stat, statfs } from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { createHash } from "node:crypto";
import { PassThrough } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGzip, createGunzip } from "node:zlib";
import { StringDecoder } from "node:string_decoder";
import { DatabaseSync } from "node:sqlite";
import { join, basename } from "node:path";

const runFile = promisify(execFile);
export function decodeResult(result) {
  const decode = (v) =>
    v.type === "null"
      ? null
      : v.type === "integer" || v.type === "float"
        ? Number(v.value)
        : v.type === "blob"
          ? Buffer.from(v.base64, "base64")
          : v.value;
  return {
    rows: (result.rows ?? []).map((row) =>
      Object.fromEntries(result.cols.map((c, i) => [c.name, decode(row[i])])),
    ),
    rowsAffected: result.affected_row_count ?? 0,
    rowsRead: Number(result.rows_read),
    rowsWritten: Number(result.rows_written),
  };
}
export class MeteredTurso {
  constructor({
    url,
    authToken,
    fetcher = fetch,
    maxReads = 5000000,
    maxWrites = 3000000,
  }) {
    this.endpoint = new URL(url.replace(/^libsql:/, "https:"));
    this.endpoint.pathname = "/v2/pipeline";
    this.token = authToken;
    this.fetcher = fetcher;
    this.maxReads = maxReads;
    this.maxWrites = maxWrites;
    this.rowsRead = 0;
    this.rowsWritten = 0;
    this.requests = 0;
    this.statements = 0;
    this.stage = "preflight";
    this.stages = {};
  }
  async send(request) {
    if (this.rowsRead >= this.maxReads || this.rowsWritten >= this.maxWrites)
      throw Error("MAINTENANCE_BUDGET_EXHAUSTED");
    this.requests++;
    const r = await this.fetcher(this.endpoint, {
      method: "POST",
      headers: {
        authorization: "Bearer " + this.token,
        "content-type": "application/json",
      },
      body: JSON.stringify({ requests: [request, { type: "close" }] }),
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) throw Error("MAINTENANCE_HTTP_" + r.status + "_NO_RETRY");
    const body = await r.json(),
      item = body.results?.[0];
    if (item?.type !== "ok")
      throw Error(
        "MAINTENANCE_SQL_" +
          String(item?.error?.code ?? "UNKNOWN").replace(/[^A-Z0-9_]/gi, "") +
          "_NO_RETRY",
      );
    return item.response;
  }
  meter(result) {
    const decoded = decodeResult(result);
    if (
      !Number.isSafeInteger(decoded.rowsRead) ||
      decoded.rowsRead < 0 ||
      !Number.isSafeInteger(decoded.rowsWritten) ||
      decoded.rowsWritten < 0
    )
      throw Error("SERVER_READ_METRICS_REQUIRED");
    this.statements++;
    this.rowsRead += decoded.rowsRead;
    this.rowsWritten += decoded.rowsWritten;
    const s = (this.stages[this.stage] ??= {
      rowsRead: 0,
      rowsWritten: 0,
      statements: 0,
    });
    s.rowsRead += decoded.rowsRead;
    s.rowsWritten += decoded.rowsWritten;
    s.statements++;
    if (this.rowsRead > this.maxReads || this.rowsWritten > this.maxWrites)
      throw Error("MAINTENANCE_BUDGET_EXCEEDED_STOP");
    return decoded;
  }
  arg(v) {
    return v === null
      ? { type: "null" }
      : typeof v === "number"
        ? { type: Number.isInteger(v) ? "integer" : "float", value: String(v) }
        : { type: "text", value: String(v) };
  }
  stmt(sql, args = [], wantRows = true) {
    return { sql, args: args.map((v) => this.arg(v)), want_rows: wantRows };
  }
  async execute(statement) {
    const { sql, args = [] } =
      typeof statement === "string" ? { sql: statement } : statement;
    const response = await this.send({
      type: "execute",
      stmt: this.stmt(sql, args),
    });
    return this.meter(response.result);
  }
  async transaction(statements) {
    const all = [{ sql: "BEGIN IMMEDIATE" }, ...statements, { sql: "COMMIT" }];
    const commit = all.length - 1;
    const steps = all.map((s, i) => ({
      stmt: this.stmt(s.sql, s.args ?? []),
      ...(i ? { condition: { type: "ok", step: i - 1 } } : {}),
    }));
    steps.push({
      stmt: this.stmt("ROLLBACK"),
      condition: { type: "not", cond: { type: "ok", step: commit } },
    });
    const response = await this.send({ type: "batch", batch: { steps } });
    for (const result of response.result.step_results ?? [])
      if (result) this.meter(result);
    const failure = (response.result.step_errors ?? []).find(Boolean);
    if (failure)
      throw Error(
        "MAINTENANCE_TRANSACTION_" +
          String(failure.code ?? "FAILED").replace(/[^A-Z0-9_]/gi, "") +
          "_NO_RETRY",
      );
    return response.result.step_results.map((r) =>
      r ? decodeResult(r) : null,
    );
  }
  summary() {
    return {
      rowsRead: this.rowsRead,
      rowsWritten: this.rowsWritten,
      requests: this.requests,
      statements: this.statements,
      byStage: this.stages,
      measurement:
        "Exact rows_read/rows_written from Turso HTTP responses; no SDK rowsAffected substitution.",
    };
  }
}
export function filterSchemaStatements(sql) {
  const statements =
    sql.match(
      /CREATE TABLE[\s\S]*?;|CREATE INDEX[\s\S]*?;|CREATE TRIGGER[\s\S]*?\nEND;/g,
    ) ?? [];
  if (statements.length !== 7) throw Error("UNEXPECTED_FILTER_SCHEMA");
  return statements.map((sql) => ({ sql }));
}
export function scanGuardStatements() {
  const statements = [];
  for (const table of ["jobs", "companies", "sources"])
    for (const event of ["INSERT", "UPDATE", "DELETE"]) {
      const fields = [
        "id",
        "company_id",
        "source_id",
        "source_job_id",
        "company_slug",
        "role_slug",
        "title",
        "location",
        "work_mode",
        "employment_type",
        "experience_requirement",
        "description",
        "skills",
        "source_url",
        "application_url",
        "status",
        "missing_checks",
        "published_at",
        "first_seen_at",
        "content_hash",
        "accepts_freshers",
        "internship",
        "location_key",
      ];
      const when =
        table === "jobs" && event === "UPDATE"
          ? " WHEN " +
            fields.map((f) => `old.${f} IS NOT new.${f}`).join(" OR ") +
            " OR (old.search_text IS NOT new.search_text AND coalesce((SELECT value FROM catalogue_meta WHERE key='catalogue_setup_alias_owner'),'') != coalesce((SELECT value FROM catalogue_meta WHERE key='catalogue_setup_owner'),'missing-owner'))"
          : "";
      statements.push({
        sql: `CREATE TRIGGER catalogue_setup_${table}_${event.toLowerCase()} AFTER ${event} ON catalogue_${table}${when} BEGIN UPDATE catalogue_meta SET value=cast(value AS INTEGER)+1 WHERE key='catalogue_setup_revision'; END;`,
      });
    }
  return statements;
}
export const dropScanGuards = () =>
  ["jobs", "companies", "sources"].flatMap((t) =>
    ["insert", "update", "delete"].map((e) => ({
      sql: `DROP TRIGGER IF EXISTS catalogue_setup_${t}_${e}`,
    })),
  );
export class FilterTotals {
  totals = new Map();
  days = new Map();
  postedDays = new Map();
  open = 0;
  add(job) {
    if (job.status !== "OPEN") return;
    this.open++;
    const base = [job.source_id, job.work_mode ?? "", job.internship];
    const key = JSON.stringify(base),
      a = this.totals.get(key);
    if (a) a[3]++;
    else this.totals.set(key, [...base, 1]);
    if (job.published_at !== null && job.published_at !== undefined) {
      const postedKey = JSON.stringify([
        job.source_id,
        String(job.published_at).slice(0, 10),
      ]);
      const posted = this.postedDays.get(postedKey);
      if (posted) posted[2]++;
      else
        this.postedDays.set(postedKey, [
          job.source_id,
          String(job.published_at).slice(0, 10),
          1,
        ]);
      const day = String(job.published_at).slice(0, 10),
        key = JSON.stringify([...base, day]),
        a = this.days.get(key);
      if (a) a[4]++;
      else this.days.set(key, [...base, day, 1]);
    }
  }
}
export class CatalogueArchive {
  constructor(path, maxBytes = 750 * 1024 * 1024) {
    this.path = path;
    this.bytes = 0;
    this.rows = {};
    this.error = null;
    this.input = new PassThrough();
    const gzip = createGzip({ level: 6 });
    gzip.on("data", (chunk) => {
      this.bytes += chunk.length;
      if (this.bytes > maxBytes) gzip.destroy(Error("BACKUP_SIZE_LIMIT"));
    });
    this.finished = pipeline(
      this.input,
      gzip,
      createWriteStream(path, { flags: "wx", mode: 0o600 }),
    ).catch((e) => {
      this.error = e;
    });
  }
  async add(value) {
    if (this.error) throw this.error;
    if (value.table) this.rows[value.table] = (this.rows[value.table] ?? 0) + 1;
    if (!this.input.write(JSON.stringify(value) + "\n"))
      await once(this.input, "drain");
  }
  async close() {
    this.input.end();
    await this.finished;
    if (this.error) throw this.error;
    return {
      bytes: this.bytes,
      rows: this.rows,
      sha256: await fileHash(this.path),
    };
  }
  async abort() {
    this.input.destroy();
    await this.finished;
  }
}
export async function fileHash(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}
export class PrivateBlob {
  constructor({ repo, cliPath, dir }) {
    this.repo = repo;
    this.cliPath = cliPath;
    this.dir = dir;
  }
  async command(args) {
    const { stdout, stderr } = await runFile(
      process.execPath,
      [this.cliPath, "blob", ...args, "--non-interactive"],
      {
        cwd: this.repo,
        env: process.env,
        timeout: 600000,
        maxBuffer: 1024 * 1024,
      },
    );
    return (stdout + "\n" + stderr).replace(/\u001b\[[0-9;]*m/g, "");
  }
  async put(file, pathname) {
    const output = await this.command([
      "put",
      file,
      "--access",
      "private",
      "--pathname",
      pathname,
    ]);
    const url = output.match(
      /https:\/\/[a-z0-9.-]+\.private\.blob\.vercel-storage\.com\/[^\s]+/i,
    )?.[0];
    if (!url) throw Error("PRIVATE_BACKUP_URL_NOT_CONFIRMED");
    return url;
  }
  async download(url, file) {
    await this.command(["get", url, "--access", "private", "--output", file]);
  }
  async probe(runId) {
    if (!process.env.BLOB_READ_WRITE_TOKEN)
      throw Error("PRIVATE_BACKUP_CREDENTIAL_REQUIRED");
    const input = join(this.dir, "private-storage-probe.json");
    await writeFile(
      input,
      JSON.stringify({ purpose: "CareerRadar private backup check", runId }),
      { mode: 0o600 },
    );
    const url = await this.put(
      input,
      "maintenance/" + runId + "/" + basename(this.dir) + "/probe.json",
    );
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (![401, 403, 404].includes(r.status))
      throw Error("BACKUP_STORE_NOT_PRIVATE");
    const downloaded = join(this.dir, "private-storage-probe-downloaded.json");
    await this.download(url, downloaded);
    if ((await fileHash(input)) !== (await fileHash(downloaded)))
      throw Error("BACKUP_STORE_READBACK_FAILED");
    return { private: true, unauthenticatedStatus: r.status };
  }
}
/** Split JSONL only on LF. Modern readline also splits literal Unicode line
 * separators, which are valid inside JSON strings from employer descriptions. */
export async function* readArchiveRecords(path) {
  const input = createReadStream(path),
    gzip = createGunzip(),
    decoder = new StringDecoder("utf8");
  input.on("error", (error) => gzip.destroy(error));
  let pending = "";
  for await (const chunk of input.pipe(gzip)) {
    pending += decoder.write(chunk);
    let at;
    while ((at = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, at);
      pending = pending.slice(at + 1);
      if (line.trim()) yield JSON.parse(line);
    }
  }
  pending += decoder.end();
  if (pending.trim()) yield JSON.parse(pending);
}
export async function restoreArchive(archivePath, outputPath, expected) {
  const db = new DatabaseSync(outputPath);
  const inserts = new Map();
  const seen = {};
  try {
    db.exec("PRAGMA foreign_keys=ON; BEGIN;");
    for await (const item of readArchiveRecords(archivePath)) {
      if (item.kind === "header") {
        for (const table of [
          "catalogue_companies",
          "catalogue_sources",
          "catalogue_jobs",
          "catalogue_meta",
        ])
          db.exec(item.schema[table]);
        continue;
      }
      if (!item.table) continue;
      if (
        ![
          "catalogue_companies",
          "catalogue_sources",
          "catalogue_jobs",
          "catalogue_meta",
        ].includes(item.table)
      )
        throw Error("INVALID_BACKUP_TABLE");
      const keys = Object.keys(item.record);
      if (keys.some((k) => !/^[_a-z0-9]+$/i.test(k)))
        throw Error("INVALID_BACKUP_COLUMN");
      let stmt = inserts.get(item.table);
      if (!stmt) {
        stmt = db.prepare(
          `INSERT INTO ${item.table}(rowid,${keys.join(",")}) VALUES(${Array(
            keys.length + 1,
          )
            .fill("?")
            .join(",")})`,
        );
        inserts.set(item.table, stmt);
      }
      stmt.run(item.rowid, ...keys.map((k) => item.record[k]));
      seen[item.table] = (seen[item.table] ?? 0) + 1;
    }
    db.exec("COMMIT");
    for (const [table, n] of Object.entries(expected))
      if (seen[table] !== n) throw Error("BACKUP_RESTORE_COUNT_MISMATCH");
    if (db.prepare("PRAGMA foreign_key_check").all().length)
      throw Error("BACKUP_RESTORE_FOREIGN_KEYS");
    return { restored: true, rows: seen, foreignKeys: true };
  } finally {
    db.close();
  }
}
