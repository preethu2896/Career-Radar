import { catalogueRead } from "../supabase/functions/_shared/publicCatalogue.ts";
import { readFile, writeFile, mkdir, statfs } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  MeteredTurso,
  FilterTotals,
  CatalogueArchive,
  PrivateBlob,
  fileHash,
  restoreArchive,
  filterSchemaStatements,
  scanGuardStatements,
  dropScanGuards,
} from "./catalogue-maintenance.mjs";
import { appendJobSearchAliases } from "../supabase/functions/_shared/catalogueSearch.ts";

if (!process.argv.includes("--apply"))
  throw Error(
    "Explicit --apply and a recently checked usage proof are required. No scan started.",
  );
const proofArg = process.argv.indexOf("--usage-proof");
if (proofArg < 0 || !process.argv[proofArg + 1])
  throw Error("USAGE_PROOF_REQUIRED");
const proof = JSON.parse(await readFile(process.argv[proofArg + 1]!, "utf8"));
const upper = Number(proof.rowBounds.job_upper_bound),
  first = Number(proof.rowBounds.job_first_rowid);
const remaining = proof.providerReadLimit - proof.providerRowsReadBefore;
if (
  !Number.isSafeInteger(upper) ||
  upper > 1000000 ||
  first < 1 ||
  remaining < Math.max(100000000, upper * 100) ||
  Date.now() - Date.parse(proof.checkedAt) > 3600000
)
  throw Error("USAGE_OR_ROW_BOUND_GUARD_FAILED");
if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN)
  throw Error("EXISTING_TURSO_ENV_REQUIRED");
const recoveryIndex = process.argv.indexOf("--verified-recovery");
const recovery =
  recoveryIndex >= 0
    ? JSON.parse(await readFile(process.argv[recoveryIndex + 1]!, "utf8"))
    : null;
if (
  recovery &&
  (!recovery.restore?.restored ||
    recovery.priorMetrics.rowsRead > 400000 ||
    recovery.priorMetrics.rowsWritten > 10000)
)
  throw Error("RECOVERY_BUDGET_OR_RESTORE_REVIEW_REQUIRED");
const resumeIndex = process.argv.indexOf("--resume-reviewed");
const resumed = resumeIndex >= 0 || !!recovery;
const reviewedRun =
  recovery?.runId ?? (resumed ? process.argv[resumeIndex + 1] : undefined);
if (resumed && !/^[a-f0-9-]{36}$/.test(reviewedRun ?? ""))
  throw Error("REVIEWED_RUN_REQUIRED");
const repo = process.cwd(),
  runId = reviewedRun ?? randomUUID(),
  dir = join(
    tmpdir(),
    "careerradar-maintenance",
    resumed ? runId + "-reviewed-" + randomUUID() : runId,
  );
await mkdir(dir, { recursive: true, mode: 0o700 });
const disk = await statfs(dir);
if (Number(disk.bavail) * Number(disk.bsize) < 5 * 1024 ** 3)
  throw Error("NEED_5GB_LOCAL_RESTORE_SPACE");
const record: any = {
  runId,
  startedAt: new Date().toISOString(),
  state: "PREFLIGHT",
  usageProof: proof,
  readBudget: 5000000,
  writeBudget: 3000000,
  automaticUpdates: false,
  retries: 0,
  resumedAfterVerifiedCommit: resumed,
  priorUsageReserve: resumed
    ? {
        reads: recovery ? 2400000 : 2000000,
        writes: recovery ? 1010000 : 1000000,
        basis:
          "Conservative reserve above the dashboard increase after the timed-out committed DDL. Exact DDL response was lost; these are budget reserves, not claimed server metrics.",
      }
    : null,
};
const recordPath = join(dir, "run-record.json");
const db = new MeteredTurso({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
  maxReads: recovery ? 2600000 : resumed ? 3000000 : 5000000,
  maxWrites: recovery ? 1990000 : resumed ? 2000000 : 3000000,
});
const blob = new PrivateBlob({
  repo,
  dir,
  cliPath:
    process.env.VERCEL_CLI_PATH ??
    join(process.env.APPDATA ?? "", "npm/node_modules/vercel/dist/index.js"),
});
const archivePath = join(dir, "catalogue.jsonl.gz");
let archive: any;
let ownsRun = false;
const save = async () => {
  record.metrics = db.summary();
  await writeFile(recordPath, JSON.stringify(record, null, 2), { mode: 0o600 });
};
const state = (status: string) => ({
  sql: "UPDATE catalogue_setup_runs SET state=?,record_json=? WHERE id=?",
  args: [
    status,
    JSON.stringify({ runId, status, recordPath, metrics: db.summary() }),
    runId,
  ],
});
async function guard() {
  const r = await db.execute({
    sql: "SELECT key,value FROM catalogue_meta WHERE key IN ('catalogue_setup_owner','catalogue_setup_revision')",
  });
  if (
    !r.rows.some(
      (r: any) => r.key === "catalogue_setup_owner" && r.value === runId,
    ) ||
    !r.rows.some(
      (r: any) => r.key === "catalogue_setup_revision" && r.value === "0",
    )
  )
    throw Error("CATALOGUE_CHANGED_STOP_NO_RETRY");
}
async function scan(
  table: string,
  max: number,
  consume: (row: any) => Promise<void>,
) {
  let after = 0,
    seen = 0;
  while (after < max) {
    await guard();
    const page = await db.execute({
      sql: `SELECT rowid AS _backup_rowid,* FROM ${table} WHERE rowid>? AND rowid<=? ORDER BY rowid LIMIT 250`,
      args: [after, max],
    });
    if (!page.rows.length) break;
    for (const raw of page.rows) {
      const { _backup_rowid, ...row } = raw;
      after = Number(_backup_rowid);
      await archive.add({ table, rowid: after, record: row });
      await consume({ ...row, _rowid: after });
      seen++;
    }
    record.cursor = { table, lastRowid: after, rows: seen };
    await save();
    if (seen % 10000 === 0)
      console.log(
        JSON.stringify({
          stage: "scan",
          table,
          rows: seen,
          rowsRead: db.rowsRead,
        }),
      );
  }
  return seen;
}
async function writeRows(table: string, columns: string[], values: any[][]) {
  for (let i = 0; i < values.length; i += 200) {
    await guard();
    const rows = values.slice(i, i + 200);
    await db.transaction([
      {
        sql: `INSERT INTO ${table}(${columns.join(",")}) VALUES ${rows.map(() => `(${columns.map(() => "?").join(",")})`).join(",")}`,
        args: rows.flat(),
      },
    ]);
    if (i % 10000 === 0)
      console.log(
        JSON.stringify({
          stage: "write-totals",
          table,
          rows: Math.min(i + 200, values.length),
          rowsRead: db.rowsRead,
          rowsWritten: db.rowsWritten,
        }),
      );
  }
}
try {
  const previous = await db.execute({
    sql: "SELECT key,value FROM catalogue_meta WHERE key IN ('catalogue_setup_run','filter_counts','search_aliases')",
  });
  const prior = previous.rows.find((r: any) => r.key === "catalogue_setup_run");
  if (prior) {
    const old = JSON.parse(prior.value);
    if (old.state === "COMPLETE") {
      console.log(
        "Setup already completed. No catalogue scan or rebuild performed.",
      );
      process.exitCode = 0;
    } else if (
      resumed &&
      old.runId === runId &&
      (old.state === "PREPARING" || (recovery && old.state === "FAILED"))
    ) {
      await guard();
      for (const table of [
        "catalogue_posted_days",
        "catalogue_filter_counts",
        "catalogue_filter_days",
      ]) {
        const empty = await db.execute(
          "SELECT 1 AS found FROM " + table + " LIMIT 1",
        );
        if (empty.rows.length)
          throw Error("RESUME_REQUIRES_EMPTY_PREPARED_TABLES");
      }
    } else throw Error("PREVIOUS_RUN_REQUIRES_REVIEW_NO_AUTOMATIC_RETRY");
    if (old.state === "COMPLETE") {
      record.state = "ALREADY_COMPLETE";
      await save();
    }
  }
  if (record.state === "ALREADY_COMPLETE") {
    /* intentionally no second pass */
  } else {
    // No scan, row edits or schema writes happen until private storage is proven.
    record.storageProbe = recovery?.storageProbe ?? (await blob.probe(runId));
    if (
      recovery &&
      (await fileHash(recovery.downloaded)) !== recovery.archive.sha256
    )
      throw Error("RECOVERY_BACKUP_HASH_MISMATCH");
    await save();
    const schema = await db.execute({
      sql: "SELECT type,name,sql FROM sqlite_master WHERE name IN ('catalogue_companies','catalogue_sources','catalogue_jobs','catalogue_meta','catalogue_job_work_cover','catalogue_job_intern_cover','catalogue_sources_checked')",
    });
    const names = new Set(schema.rows.map((r: any) => r.name));
    for (const name of [
      "catalogue_job_work_cover",
      "catalogue_job_intern_cover",
      "catalogue_sources_checked",
    ])
      if (!names.has(name) && !process.argv.includes("--allow-index-builds"))
        throw Error("INDEX_BUILD_APPROVAL_REQUIRED_" + name);
    const mainSchema = Object.fromEntries(
      schema.rows
        .filter((r: any) => r.type === "table")
        .map((r: any) => [r.name, r.sql]),
    );
    const originalMeta = await db.execute({
      sql: "SELECT rowid AS _backup_rowid,* FROM catalogue_meta ORDER BY rowid",
    });
    const sql = await readFile(
      resolve(repo, "catalogue/migrations/20261202_filter_counts.sql"),
      "utf8",
    );
    const priorModel = originalMeta.rows.find(
      (r: any) => r.key === "read_model",
    )?.value;
    const readModelSql = await readFile(
      resolve(repo, "catalogue/migrations/20261127_catalogue_read_model.sql"),
      "utf8",
    );
    const readModelSchema = (
      readModelSql.match(
        /CREATE TABLE[\s\S]*?;|CREATE INDEX[\s\S]*?;|CREATE TRIGGER[\s\S]*?\nEND;/g,
      ) ?? []
    ).map((sql) => ({ sql }));
    if (
      priorModel !== "posted-days-v1" &&
      !process.argv.includes("--allow-index-builds")
    )
      throw Error("READ_MODEL_SETUP_APPROVAL_REQUIRED");
    record.indexBuildsApproved = process.argv.includes("--allow-index-builds");
    db.stage = "install-guard";
    if (!resumed)
      await db.transaction([
        {
          sql: "CREATE TABLE IF NOT EXISTS catalogue_setup_runs(id TEXT PRIMARY KEY,state TEXT NOT NULL,scan_revision INTEGER NOT NULL DEFAULT 0 CHECK(scan_revision=0),record_json TEXT NOT NULL)",
        },
        {
          sql: "INSERT INTO catalogue_setup_runs(id,state,record_json) VALUES(?,'PREPARING',?)",
          args: [runId, JSON.stringify({ runId, recordPath })],
        },
        {
          sql: "INSERT INTO catalogue_meta(key,value) VALUES('catalogue_setup_run',?)",
          args: [JSON.stringify({ runId, state: "PREPARING" })],
        },
        {
          sql: "INSERT INTO catalogue_meta(key,value) VALUES('catalogue_setup_owner',?),('catalogue_setup_revision','0')",
          args: [runId],
        },
        ...readModelSchema,
        ...filterSchemaStatements(sql),
        ...scanGuardStatements(),
      ]);
    if (recovery) {
      // No job scan: confirm source snapshots have not changed since the backup.
      const live = await db.execute(
        "SELECT id,last_success_at,snapshot_count,enabled FROM catalogue_sources ORDER BY id",
      );
      const expected = [...recovery.sources].sort((a: any, b: any) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      );
      if (JSON.stringify(live.rows) !== JSON.stringify(expected))
        throw Error("SOURCE_CHANGED_SINCE_BACKUP");
      await guard();
      await db.transaction([...dropScanGuards(), ...scanGuardStatements()]);
    }
    if (resumed) {
      const expected = [
        ...readModelSchema,
        ...filterSchemaStatements(sql),
        ...scanGuardStatements(),
      ]
        .map(
          (s) =>
            s.sql.match(
              /CREATE (?:TABLE|INDEX|TRIGGER)(?: IF NOT EXISTS)? (\w+)/,
            )?.[1],
        )
        .filter(Boolean);
      const present = await db.execute({
        sql:
          "SELECT name FROM sqlite_master WHERE name IN (" +
          expected.map(() => "?").join(",") +
          ")",
        args: expected,
      });
      if (present.rows.length !== new Set(expected).size)
        throw Error("REVIEWED_SCHEMA_INCOMPLETE");
    }
    ownsRun = true;
    const totals = new FilterTotals(),
      aliases: any[] = [];
    if (recovery) {
      for (const row of recovery.totals)
        totals.totals.set(JSON.stringify(row.slice(0, 3)), row);
      for (const row of recovery.days)
        totals.days.set(JSON.stringify(row.slice(0, 4)), row);
      for (const row of recovery.postedDays)
        totals.postedDays.set(JSON.stringify(row.slice(0, 2)), row);
      totals.open = recovery.openJobs;
      aliases.push(...recovery.aliases);
      record.archive = recovery.archive;
      record.restore = recovery.restore;
      record.backupUrl = recovery.backupUrl;
      record.openJobs = totals.open;
      record.aliasUpdates = aliases.length;
      record.recoveredFromExistingBackup = true;
    } else {
      archive = new CatalogueArchive(archivePath);
      record.state = "SCANNING";
      await archive.add({
        kind: "header",
        version: 1,
        createdAt: new Date().toISOString(),
        runId,
        schema: mainSchema,
        scope:
          "Public catalogue tables only; private accounts/resumes remain in Supabase.",
      });
      db.stage = "backup-companies";
      await scan(
        "catalogue_companies",
        Number(proof.rowBounds.company_upper_bound),
        async () => {},
      );
      db.stage = "backup-sources";
      await scan(
        "catalogue_sources",
        Number(proof.rowBounds.source_upper_bound),
        async () => {},
      );
      for (const raw of originalMeta.rows) {
        const { _backup_rowid, ...row } = raw;
        await archive.add({
          table: "catalogue_meta",
          rowid: _backup_rowid,
          record: row,
        });
      }
      db.stage = "backup-jobs";
      await scan("catalogue_jobs", upper, async (row: any) => {
        totals.add(row);
        const next = appendJobSearchAliases(row.search_text);
        if (next !== row.search_text)
          aliases.push([row._rowid, row.search_text, next]);
      });
      await guard();
      record.archive = await archive.close();
      record.openJobs = totals.open;
      record.aliasUpdates = aliases.length;
      await writeFile(
        join(dir, "prepared-totals.json"),
        JSON.stringify({
          totals: [...totals.totals.values()],
          days: [...totals.days.values()],
          aliases,
        }),
        { mode: 0o600 },
      );
      record.state = "UPLOADING_BACKUP";
      await save();
      record.backupUrl = await blob.put(
        archivePath,
        "catalogue-backups/" + runId + "/catalogue.jsonl.gz",
      );
      const downloaded = join(dir, "downloaded-catalogue.jsonl.gz");
      await blob.download(record.backupUrl, downloaded);
      if ((await fileHash(downloaded)) !== record.archive.sha256)
        throw Error("REMOTE_BACKUP_HASH_MISMATCH");
      console.log(
        JSON.stringify({
          stage: "restore-backup",
          rows: record.archive.rows,
          bytes: record.archive.bytes,
        }),
      );
      record.restore = await restoreArchive(
        downloaded,
        join(dir, "restored.sqlite"),
        record.archive.rows,
      );
    }
    record.state = "BACKUP_VERIFIED";
    await save();
    await guard();
    db.stage = "write-summaries";
    if (priorModel !== "posted-days-v1") {
      const existing = await db.execute(
        "SELECT 1 AS found FROM catalogue_posted_days LIMIT 1",
      );
      if (existing.rows.length)
        throw Error("EXISTING_POSTED_TOTALS_REQUIRE_REVIEW");
      await writeRows(
        "catalogue_posted_days",
        ["source_id", "day", "n"],
        [...totals.postedDays.values()],
      );
    }
    await writeRows(
      "catalogue_filter_counts",
      ["source_id", "work_mode", "internship", "n"],
      [...totals.totals.values()],
    );
    await writeRows(
      "catalogue_filter_days",
      ["source_id", "work_mode", "internship", "day", "n"],
      [...totals.days.values()],
    );
    db.stage = "write-aliases";
    for (let i = 0; i < aliases.length; i += 50) {
      await guard();
      const changed = await db.transaction([
        {
          sql: "INSERT INTO catalogue_meta(key,value) VALUES('catalogue_setup_alias_owner',?)",
          args: [runId],
        },
        ...aliases.slice(i, i + 50).map(([rowid, old, next]) => ({
          sql: "UPDATE catalogue_jobs SET search_text=? WHERE rowid=? AND search_text=?",
          args: [next, rowid, old],
        })),
        {
          sql: "DELETE FROM catalogue_meta WHERE key='catalogue_setup_alias_owner'",
        },
      ]);
      if (changed.slice(2, -2).some((r: any) => r?.rowsAffected !== 1))
        throw Error("ALIAS_ROW_CHANGED_STOP_NO_RETRY");
      if (i % 1000 === 0)
        console.log(
          JSON.stringify({
            stage: "aliases",
            rows: Math.min(i + 50, aliases.length),
            rowsRead: db.rowsRead,
          }),
        );
    }
    db.stage = "sample-verification";
    const samples = await db.execute({
      sql: "SELECT id FROM catalogue_sources WHERE enabled=1 AND snapshot_count<=1000 ORDER BY last_success_at DESC LIMIT 3",
    });
    record.samples = [];
    for (const source of samples.rows) {
      await guard();
      const raw = await db.execute({
        sql: "SELECT coalesce(work_mode,'') AS work_mode,internship,count(*) AS n FROM catalogue_jobs INDEXED BY catalogue_job_source WHERE source_id=? AND status='OPEN' GROUP BY coalesce(work_mode,''),internship ORDER BY work_mode,internship",
        args: [source.id],
      });
      const prepared = await db.execute({
        sql: "SELECT work_mode,internship,n FROM catalogue_filter_counts WHERE source_id=? ORDER BY work_mode,internship",
        args: [source.id],
      });
      if (JSON.stringify(raw.rows) !== JSON.stringify(prepared.rows))
        throw Error("LIVE_SAMPLE_TOTALS_MISMATCH");
      const rawDays = await db.execute({
        sql: "SELECT coalesce(work_mode,'') AS work_mode,internship,substr(published_at,1,10) AS day,count(*) AS n FROM catalogue_jobs INDEXED BY catalogue_job_source WHERE source_id=? AND status='OPEN' AND published_at IS NOT NULL GROUP BY coalesce(work_mode,''),internship,substr(published_at,1,10) ORDER BY work_mode,internship,day",
        args: [source.id],
      });
      const preparedDays = await db.execute({
        sql: "SELECT work_mode,internship,day,n FROM catalogue_filter_days WHERE source_id=? ORDER BY work_mode,internship,day",
        args: [source.id],
      });
      if (JSON.stringify(rawDays.rows) !== JSON.stringify(preparedDays.rows))
        throw Error("LIVE_SAMPLE_DAYS_MISMATCH");
      record.samples.push({
        sourceId: source.id,
        match: true,
        total: raw.rows.reduce((n: number, r: any) => n + Number(r.n), 0),
      });
    }
    record.searchBudgets = [];
    db.stage = "search-budget-checks";
    for (const [query, ceiling] of [
      ["a", 0],
      ["%", 0],
      ["_", 0],
      ["c++", 50000],
      ["c#", 50000],
      [".net", 50000],
      ["", 50000],
    ] as const) {
      const before = db.rowsRead;
      const result: any = await catalogueRead(
        {
          execute: (s: any) => db.execute(s),
          dailyCounts: true,
          filterCounts: true,
          searchAliases: true,
        },
        new URL(
          "https://maintenance.invalid/?action=jobs&limit=24&query=" +
            encodeURIComponent(query),
        ),
      );
      const rowsRead = db.rowsRead - before;
      record.searchBudgets.push({
        query,
        rowsRead,
        ceiling,
        rows: result.rows.length,
      });
      if (
        rowsRead > ceiling ||
        result.rows.length > 24 ||
        result.rows.some((r: any) => r.status !== "OPEN")
      )
        throw Error("SEARCH_READ_CEILING_FAILED_" + query);
    }
    record.state = "VERIFIED";
    await save();
    await guard();
    db.stage = "activate";
    await db.transaction([
      {
        sql: "UPDATE catalogue_setup_runs SET scan_revision=CASE WHEN (SELECT value FROM catalogue_meta WHERE key='catalogue_setup_owner')=? THEN cast((SELECT value FROM catalogue_meta WHERE key='catalogue_setup_revision') AS INTEGER) ELSE 1 END WHERE id=?",
        args: [runId, runId],
      },
      {
        sql: "INSERT INTO catalogue_meta(key,value) VALUES('read_model','posted-days-v1'),('filter_counts','source-facets-v1'),('search_aliases','skill-aliases-v1') ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      },
      state("COMPLETE"),
      {
        sql: "UPDATE catalogue_meta SET value=? WHERE key='catalogue_setup_run'",
        args: [
          JSON.stringify({
            runId,
            state: "COMPLETE",
            recordPath,
            backupUrl: record.backupUrl,
            sha256: record.archive.sha256,
          }),
        ],
      },
      ...dropScanGuards(),
    ]);
    record.state = "COMPLETE";
    record.finishedAt = new Date().toISOString();
    await save();
    console.log(
      JSON.stringify({
        runId,
        state: record.state,
        rows: record.archive.rows,
        backupBytes: record.archive.bytes,
        backupVerified: true,
        samples: record.samples,
        metrics: db.summary(),
        recordPath,
      }),
    );
  }
} catch (error: any) {
  record.state = "FAILED";
  record.failure = String(error?.message ?? "UNKNOWN").slice(0, 240);
  record.failedAt = new Date().toISOString();
  if (archive && !record.archive) await archive.abort().catch(() => {});
  if (ownsRun) {
    try {
      db.stage = "cleanup-after-failure";
      await db.transaction([
        state("FAILED"),
        {
          sql: "UPDATE catalogue_meta SET value=? WHERE key='catalogue_setup_run'",
          args: [JSON.stringify({ runId, state: "FAILED", recordPath })],
        },
      ]);
      record.scanGuardsRetained = true;
    } catch {
      record.cleanupRequiresReview = true;
    }
  }
  await save();
  console.error(
    JSON.stringify({
      state: "FAILED",
      reason: record.failure,
      recordPath,
      metrics: db.summary(),
      retry: false,
    }),
  );
  process.exitCode = 1;
}
