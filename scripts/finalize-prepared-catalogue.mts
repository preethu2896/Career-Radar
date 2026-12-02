import { readFile, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { MeteredTurso, dropScanGuards } from "./catalogue-maintenance.mjs";
import { catalogueRead } from "../supabase/functions/_shared/publicCatalogue.ts";
if (!process.argv.includes("--apply") || !process.argv[2])
  throw Error("EXPLICIT_REVIEWED_RECORD_AND_APPLY_REQUIRED");
const prior = JSON.parse(await readFile(process.argv[2], "utf8"));
if (
  !prior.restore?.restored ||
  prior.samples?.length !== 3 ||
  prior.samples.some((s: any) => !s.match) ||
  prior.failure !== "SEARCH_READ_CEILING_FAILED_c++"
)
  throw Error("PREPARED_STATE_REQUIRES_MANUAL_REVIEW");
const dir = dirname(process.argv[2]),
  runId = prior.runId;
const db = new MeteredTurso({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
  maxReads: 200000,
  maxWrites: 1000,
});
const report: any = {
  runId,
  startedAt: new Date().toISOString(),
  priorUsageReserve: { reads: 2600000, writes: 1550000 },
  backup: prior.archive,
  restore: prior.restore,
  samples: [],
  searchBudgets: [],
  automaticUpdates: false,
};
const save = async () =>
  writeFile(
    join(dir, "final-verification.json"),
    JSON.stringify({ ...report, metrics: db.summary() }, null, 2),
    { mode: 0o600 },
  );
const guard = async () => {
  const r = await db.execute(
    "SELECT key,value FROM catalogue_meta WHERE key IN ('catalogue_setup_owner','catalogue_setup_revision','catalogue_setup_run')",
  );
  const get = (k: string) => r.rows.find((x: any) => x.key === k)?.value;
  if (
    get("catalogue_setup_owner") !== runId ||
    get("catalogue_setup_revision") !== "0"
  )
    throw Error("CATALOGUE_CHANGED_STOP");
  return JSON.parse(get("catalogue_setup_run"));
};
try {
  const state = await guard();
  if (state.state === "COMPLETE") {
    console.log(
      JSON.stringify({
        state: "ALREADY_COMPLETE",
        scan: false,
        rebuild: false,
        metrics: db.summary(),
      }),
    );
    process.exit(0);
  }
  // The previous record already includes a full hash-matched remote readback and restore.
  const privacy = await fetch(prior.backupUrl, {
    signal: AbortSignal.timeout(15000),
  });
  await privacy.body?.cancel();
  if (privacy.status !== 403) throw Error("PRIVATE_BACKUP_ACCESS_CHECK_FAILED");
  report.unauthenticatedBackupStatus = privacy.status;
  for (const sample of prior.samples) {
    const raw = await db.execute({
      sql: "SELECT coalesce(work_mode,'') AS work_mode,internship,count(*) AS n FROM catalogue_jobs INDEXED BY catalogue_job_source WHERE source_id=? AND status='OPEN' GROUP BY coalesce(work_mode,''),internship ORDER BY work_mode,internship",
      args: [sample.sourceId],
    });
    const prepared = await db.execute({
      sql: "SELECT work_mode,internship,n FROM catalogue_filter_counts WHERE source_id=? ORDER BY work_mode,internship",
      args: [sample.sourceId],
    });
    if (JSON.stringify(raw.rows) !== JSON.stringify(prepared.rows))
      throw Error("SAMPLE_MISMATCH");
    report.samples.push({ ...sample, match: true });
  }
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
    const reads = db.rowsRead - before;
    report.searchBudgets.push({
      query,
      rowsRead: reads,
      ceiling,
      rows: result.rows.length,
    });
    await save();
    if (
      reads > ceiling ||
      result.rows.length > 24 ||
      result.rows.some((r: any) => r.status !== "OPEN")
    )
      throw Error("SEARCH_CEILING_FAILED");
  }
  await guard();
  await db.transaction([
    {
      sql: "UPDATE catalogue_setup_runs SET scan_revision=CASE WHEN (SELECT value FROM catalogue_meta WHERE key='catalogue_setup_owner')=? THEN cast((SELECT value FROM catalogue_meta WHERE key='catalogue_setup_revision') AS INTEGER) ELSE 1 END WHERE id=?",
      args: [runId, runId],
    },
    {
      sql: "INSERT INTO catalogue_meta(key,value) VALUES('read_model','posted-days-v1'),('filter_counts','source-facets-v1'),('search_aliases','skill-aliases-v1') ON CONFLICT(key) DO UPDATE SET value=excluded.value",
    },
    {
      sql: "UPDATE catalogue_setup_runs SET state='COMPLETE',record_json=? WHERE id=?",
      args: [
        JSON.stringify({
          runId,
          state: "COMPLETE",
          verificationPath: join(dir, "final-verification.json"),
        }),
        runId,
      ],
    },
    {
      sql: "UPDATE catalogue_meta SET value=? WHERE key='catalogue_setup_run'",
      args: [
        JSON.stringify({
          runId,
          state: "COMPLETE",
          sha256: prior.archive.sha256,
          verificationPath: join(dir, "final-verification.json"),
        }),
      ],
    },
    ...dropScanGuards(),
  ]);
  report.state = "COMPLETE";
  report.finishedAt = new Date().toISOString();
  await save();
  console.log(JSON.stringify({ ...report, metrics: db.summary() }));
} catch (e: any) {
  report.state = "FAILED";
  report.failure = e.message;
  await save();
  console.error(
    JSON.stringify({
      state: report.state,
      failure: report.failure,
      metrics: db.summary(),
      retry: false,
    }),
  );
  process.exitCode = 1;
}
