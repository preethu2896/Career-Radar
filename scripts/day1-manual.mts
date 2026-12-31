import { loadEnvFile } from "node:process";
import { readFile, writeFile, copyFile, mkdir } from "node:fs/promises";
import { writeFileSync, appendFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import {
  DAY1,
  Day1Budget,
  guardedWriter,
} from "../supabase/functions/_shared/catalogueRunBudget.ts";
import {
  MAX_ELIGIBLE_PUBLIC_JOBS,
  assertFreshnessWindow,
  computeExpectedEligibleSet,
  verifyExactEligibilitySet,
} from "../supabase/functions/_shared/day1Eligibility.ts";
import {
  executeAtomicRecoveryTransition,
  parseRecoveryCliArgs,
  runBoundedRecoveryPreflight,
  validateRecoveryApproval,
  validateRecoveryBudget,
} from "../supabase/functions/_shared/day1RecoveryControl.ts";
import { runDay1RecoveryFlow } from "../supabase/functions/_shared/day1RecoveryRunner.ts";
import { createDay1RecoveryAdapter } from "../supabase/functions/_shared/day1RecoveryAdapter.ts";
import { validateRecoveryEntryPointReady } from "../supabase/functions/_shared/day1RecoveryLiveWiring.ts";
const root =
    process.env.CAREERRADAR_ROOT ?? "C:/Users/preet/OneDrive/Desktop/startupss",
  out =
    process.env.CAREERRADAR_DAY1_OUT ??
    "C:/Users/preet/OneDrive/Desktop/REA/day1-run-20261204";
let signalAborted = false;
let abortReason: string | undefined;
const onTerminateSignal = (sig: string) => {
  signalAborted = true;
  abortReason ??= "SIGNAL_" + sig;
};
process.once("SIGINT", () => onTerminateSignal("SIGINT"));
process.once("SIGTERM", () => onTerminateSignal("SIGTERM"));
const isAborted = () => signalAborted || budgetRef.stopped;
let budgetRef: { stopped: boolean } = { stopped: false };
const cliMode = parseRecoveryCliArgs(process.argv);
if (cliMode.isRecoveryExecution && cliMode.isOrdinaryDay1Execution) {
  throw Error("CONFLICTING_EXECUTION_FLAGS");
}
if (cliMode.isRecoveryExecution) {
  const recoveryApproval = JSON.parse(
    await readFile(root + "/catalogue/day1-recovery-approval.json", "utf8"),
  );
  const recoveryBudget = JSON.parse(
    await readFile(root + "/catalogue/day1-recovery-budget.json", "utf8"),
  );
  validateRecoveryBudget(recoveryBudget);
  validateRecoveryApproval(recoveryApproval, recoveryBudget, {
    requireEnabled: true,
  });
  // Fail closed until owner confirms January Turso quota reset and explicitly
  // authorizes live execution.
  void executeAtomicRecoveryTransition;
  void runBoundedRecoveryPreflight;
  void runDay1RecoveryFlow;
  void createDay1RecoveryAdapter;
  void validateRecoveryEntryPointReady;
  throw Error("LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A");
}
if (!cliMode.isOrdinaryDay1Execution)
  throw Error("EXPLICIT_DAY1_APPROVAL_FLAG_REQUIRED");
loadEnvFile(root + "/.env.local");
loadEnvFile(root + "/.env.turso.local");
loadEnvFile(root + "/.env.public-ops.local");
const require = createRequire(root + "/package.json"),
  {
    S3Client,
    PutObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    CopyObjectCommand,
  } = require("@aws-sdk/client-s3");
const engine = await import(
    pathToFileURL(root + "/supabase/functions/_shared/incrementalCatalogue.ts")
      .href
  ),
  { meteredCatalogueWriter } = await import(
    pathToFileURL(
      root + "/supabase/functions/_shared/catalogueWriteTransport.ts",
    ).href
  ),
  { recordUsage } = await import(
    pathToFileURL(root + "/server/catalogueUsagePostgres.ts").href
  ),
  { deliverOperationalAlert } = await import(
    pathToFileURL(root + "/supabase/functions/_shared/catalogueAlerts.ts").href
  ),
  backups = await import(
    pathToFileURL(root + "/scripts/incrementalBackup.ts").href
  );
const input = JSON.parse(
    await readFile(out + "/preflight-private.json", "utf8"),
  ),
  proof = JSON.parse(await readFile(out + "/local-proof.json", "utf8")),
  policy = JSON.parse(
    await readFile(root + "/catalogue/day1-approval.json", "utf8"),
  );
if (
  !proof.passed ||
  policy.scheduleApproved ||
  policy.day2Approved ||
  JSON.stringify(policy.approvedSourceIds) !==
    JSON.stringify(DAY1.map((s) => s.id))
)
  throw Error("APPROVAL_OR_LOCAL_PROOF_INVALID");
if (
  input.sources.length !== 3 ||
  input.sources.some(
    (s: any, i: number) =>
      s.source.id !== DAY1[i]!.id || s.jobs.length < 20 || s.jobs.length > 100,
  )
)
  throw Error("APPROVED_FEEDS_CHANGED_OR_EXPIRED");
const runId = "day1-" + new Date().toISOString().replace(/[:.]/g, "-"),
  budget = new Day1Budget();
budget.used = input.budget;
budget.weights = input.sources.map((s: any) => s.jobs.length);
await writeFile(
  out + "/run-started.json",
  JSON.stringify({ runId, approvedIds: DAY1.map((s) => s.id) }),
  { flag: "wx", mode: 0o600 },
);
const log: any = {
  runId,
  startedAt: new Date().toISOString(),
  mode: "manual-first-import",
  approvedSources: DAY1.map((s) => ({
    id: s.id,
    name: s.name,
    reads: s.reads,
    writes: s.writes,
  })),
  scheduleInstalled: false,
  day2Approved: false,
  stages: [],
  sources: [],
  errors: [],
  committed: false,
};
const hash = (v: any) => createHash("sha256").update(v).digest("hex");
const raw = meteredCatalogueWriter(
  process.env.TURSO_DATABASE_URL!,
  process.env.TURSO_AUTH_TOKEN!,
);
let controlReady = false;
let armed = false,
  outer = false,
  mirror: DatabaseSync | undefined;
const persist = () => {
  writeFileSync(
    out + "/live-budget-used.json",
    JSON.stringify({
      used: budget.used,
      sharedAllocatedR: budget.sharedAllocatedR,
      sharedAllocatedW: budget.sharedAllocatedW,
      total: budget.total(),
    }),
    { mode: 0o600 },
  );
  writeFileSync(
    out + "/run-log.json",
    JSON.stringify(
      { ...log, budget: budget.used, total: budget.total() },
      null,
      2,
    ),
    { mode: 0o600 },
  );
};
const critical = async (s: any) => {
  const r = raw.rowsRead,
    w = raw.rowsWritten;
  const result = await raw.execute(s);
  const phase = budget.phase,
    stopped = budget.stopped;
  budget.phase = "prep";
  budget.stopped = false;
  try {
    budget.charge(raw.rowsRead - r, raw.rowsWritten - w);
  } finally {
    budget.phase = phase;
    budget.stopped = stopped;
  }
  persist();
  return result;
};
const trace: any[] = [];
const bounded = guardedWriter(
  raw,
  budget,
  (s, r, w, phase) => {
    trace.push({ ...s, reads: r, writes: w, phase });
    appendFileSync(
      out + "/executed-sql-private.jsonl",
      JSON.stringify({ ...s, reads: r, writes: w, phase }) + "\n",
      { mode: 0o600 },
    );
    if (
      mirror &&
      /^(?:INSERT INTO|UPDATE|DELETE FROM|CREATE TABLE IF NOT EXISTS) (?:public_|catalogue_meta)/.test(
        s.sql,
      )
    )
      mirror.prepare(s.sql).run(...(s.args ?? []));
    persist();
  },
  {
    isAborted: () => isAborted(),
    beforeBatch: async () => {
      if (armed) await checkGate();
    },
    beforeCommit: async () => {
      if (armed) await checkGate();
    },
  },
);
budgetRef = budget;
const checkGate = async () => {
  if (signalAborted) throw Error(abortReason ?? "SIGNAL_ABORTED");
  budget.reserve(4, 0);
  const r = raw.rowsRead,
    w = raw.rowsWritten;
  const row = (
    await raw.execute({
      sql: "SELECT kill_switch,run_id FROM catalogue_day1_control WHERE id=1",
    })
  ).rows[0];
  budget.charge(raw.rowsRead - r, raw.rowsWritten - w);
  persist();
  if (!row || row.kill_switch !== 0 || row.run_id !== runId)
    throw Error("MANUAL_KILL_SWITCH_ON");
};
const execute = async (s: any) => {
  if (signalAborted) throw Error(abortReason ?? "SIGNAL_ABORTED");
  const sql = typeof s === "string" ? s : s.sql;
  if (
    armed &&
    !/^SELECT|^BEGIN|^COMMIT|^ROLLBACK/.test(sql) &&
    !sql.includes("catalogue_day1_control")
  )
    await checkGate();
  return bounded.execute(s);
};
const db: any = {
  execute,
  batch: async (ss: any[]) => {
    if (signalAborted) throw Error(abortReason ?? "SIGNAL_ABORTED");
    if (armed) await checkGate();
    return bounded.batch(ss);
  },
  transaction: async () => {
    if (!outer) throw Error("OUTER_ATOMIC_TRANSACTION_REQUIRED");
    return {
      execute,
      batch: db.batch,
      commit: async () => {},
      rollback: async () => {},
    };
  },
};
async function stage(name: string, phase: string, fn: () => Promise<any>) {
  budget.phase = phase;
  const b = budget.total(),
    t = Date.now(),
    result = await fn(),
    after = budget.total(),
    row = {
      name,
      reads: after.reads - b.reads,
      writes: after.writes - b.writes,
      ms: Date.now() - t,
      result,
    };
  log.stages.push(row);
  persist();
  console.log(
    JSON.stringify({
      stage: name,
      reads: row.reads,
      writes: row.writes,
      ms: row.ms,
      result,
    }),
  );
  return result;
}
async function alive<T>(task: Promise<T>): Promise<T> {
  let done = false,
    value: T,
    error: any;
  task.then(
    (v) => {
      value = v;
      done = true;
    },
    (e) => {
      error = e;
      done = true;
    },
  );
  while (!done) {
    await Promise.race([
      task.catch(() => {}),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
    if (!done) await checkGate();
  }
  if (error) throw error;
  return value!;
}
const Bucket = process.env.ARCHIVE_S3_BUCKET,
  s3 = new S3Client({
    endpoint: process.env.ARCHIVE_S3_ENDPOINT,
    region: process.env.ARCHIVE_S3_REGION ?? "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: process.env.ARCHIVE_S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.ARCHIVE_S3_SECRET_ACCESS_KEY,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
const day = new Date().toISOString().slice(0, 10),
  stagingKey = "staging-runs/" + runId + "/catalogue.jsonl.gz",
  dailyKey = "hot-daily/" + day + "/catalogue.jsonl.gz";
async function uploadVerified(key: string, bytes: Buffer) {
  const checksum = hash(bytes);
  await s3.send(
    new PutObjectCommand({
      Bucket,
      Key: key,
      Body: bytes,
      ContentType: "application/gzip",
      Metadata: { sha256: checksum },
    }),
  );
  const r = await s3.send(new GetObjectCommand({ Bucket, Key: key }));
  const downloaded = Buffer.from(await r.Body.transformToByteArray());
  if (hash(downloaded) !== checksum) throw Error("R2_DOWNLOAD_CHECKSUM_FAILED");
  return { bytes: bytes.length, sha256: checksum, downloadVerified: true };
}
async function usage(eventId: string, reads: number, known = true) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await recordUsage({
        requestId: eventId,
        at: new Date().toISOString(),
        action: "day1_manual",
        rowsRead: reads,
        measurement: known ? "complete" : "partial",
      });
    } catch {
      if (attempt === 2) throw Error("USAGE_LEDGER_FAILED");
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}
try {
  const status = await fetch(
    "https://fahvirvrmozvkanmuwnu.supabase.co/functions/v1/sync-catalogue",
    { method: "POST", signal: AbortSignal.timeout(15000) },
  );
  if (status.status !== 423) throw Error("AUTOMATIC_WORKER_MUST_STAY_OFF");
  const health = await usage("day1-approved-preflight-20261204", 815);
  if (health!.incomplete || health!.rowsRead >= 125000000)
    throw Error("USAGE_HEALTH_FAILED");
  await deliverOperationalAlert(
    "CareerRadar Day 1 safety test: manual run is limited to Meesho, InMobi and Sarvam AI. Scheduling remains OFF.",
    process.env,
  );
  const { collectFeed } = await import(
    pathToFileURL(root + "/supabase/functions/_shared/jobFeeds.ts").href
  );
  for (const s of input.sources) {
    budget.assertSource(s.source.id);
    const visible = new Set<string>();
    const fetcher = async (...args: Parameters<typeof fetch>) => {
      const r = await fetch(...args);
      if (r.ok) {
        const p = await r.clone().json();
        for (const j of Array.isArray(p) ? p : p.jobs) {
          if (
            j.isListed === false ||
            j.internal_job_id === null ||
            /\b(?:general (?:application|interest)|expression of interest|talent (?:pool|community|network)|future opportunities|join our talent)\b/i.test(
              j.title ?? j.text ?? "",
            )
          )
            continue;
          visible.add(String(j.id));
        }
      }
      return r;
    };
    const checkedAt = new Date().toISOString(),
      jobs = await collectFeed(
        { ...s.source, company_name: s.company.name, scope: "WORLDWIDE" },
        fetcher,
        checkedAt,
        45000,
      );
    if (
      jobs.length < 20 ||
      jobs.length > 100 ||
      visible.size !== jobs.length ||
      jobs.some((j: any) => !visible.has(j.source_job_id))
    )
      throw Error("FULL_BOARD_COVERAGE_REJECTED");
    log.stages.push({
      name: s.company.name + " fetch",
      fetched: jobs.length,
      reads: 0,
      writes: 0,
    });
    s.jobs = jobs;
    s.checkedAt = checkedAt;
  }
  budget.weights = input.sources.map((s: any) => s.jobs.length);
  await writeFile(out + "/actual-input-private.json", JSON.stringify(input), {
    mode: 0o600,
  });
  budget.phase = "prep";
  await bounded.execute(
    "CREATE TABLE IF NOT EXISTS catalogue_day1_control(id INTEGER PRIMARY KEY CHECK(id=1),kill_switch INTEGER NOT NULL,run_id TEXT NOT NULL,allowed_ids TEXT NOT NULL,status TEXT NOT NULL,log_json TEXT NOT NULL)",
  );
  controlReady = true;
  const existing = (
    await bounded.execute("SELECT id FROM catalogue_day1_control WHERE id=1")
  ).rows;
  if (existing.length) throw Error("DAY1_FIRST_RUN_ALREADY_RECORDED");
  await bounded.execute({
    sql: "INSERT INTO catalogue_day1_control(id,kill_switch,run_id,allowed_ids,status,log_json)VALUES(1,1,?,?,?,?)",
    args: [runId, JSON.stringify(DAY1.map((s) => s.id)), "prepared", "{}"],
  });
  const generation = (
      await bounded.execute({
        sql: "SELECT value FROM catalogue_meta WHERE key=?",
        args: ["public_generation"],
      })
    ).rows[0]?.value,
    expected = input.tables.catalogue_meta.find(
      (r: any) => r.key === "public_generation",
    )?.value;
  if (generation !== expected)
    throw Error("PUBLIC_SNAPSHOT_GENERATION_CHANGED");
  await copyFile(
    out + "/preflight-local.sqlite",
    out + "/production-mirror.sqlite",
  );
  mirror = new DatabaseSync(out + "/production-mirror.sqlite");
  for (const sql of engine.INCREMENTAL_SCHEMA) mirror.exec(sql);
  mirror.exec("BEGIN");
  await bounded.execute({
    sql: "UPDATE catalogue_day1_control SET kill_switch=0,status='running' WHERE id=1 AND run_id=?",
    args: [runId],
  });
  armed = true;
  await bounded.execute("BEGIN IMMEDIATE");
  outer = true;
  await stage("shared preparation", "prep", () =>
    engine.bootstrapIncrementalModel(db),
  );
  for (const s of input.sources) {
    budget.assertSource(s.source.id);
    await stage(s.company.name + " register", s.source.id, () =>
      engine.registerIncrementalSource(db, s.source.id),
    );
  }
  for (const s of input.sources) {
    const old = new Map(s.historical.map((j: any) => [j.source_job_id, j])),
      ids = new Set(s.jobs.map((j: any) => j.source_job_id)),
      counts = {
        fetched: s.jobs.length,
        newRaw: 0,
        reopened: 0,
        changedExisting: 0,
        unchanged: 0,
        missingFirst: 0,
        closed: 0,
      };
    for (const j of s.jobs) {
      const o: any = old.get(j.source_job_id);
      if (!o) counts.newRaw++;
      else if (o.status === "CLOSED") counts.reopened++;
      else if (o.content_hash === hash(JSON.stringify(j))) counts.unchanged++;
      else counts.changedExisting++;
    }
    for (const o of s.historical) {
      if (o.status !== "CLOSED" && !ids.has(o.source_job_id)) {
        if (o.missing_checks + 1 >= 2) counts.closed++;
        else counts.missingFirst++;
      }
    }
    const result = await stage(
      s.company.name + " full board",
      s.source.id,
      () =>
        engine.ingestIncrementalSource(
          db,
          { ...s.source, company_name: s.company.name, scope: "WORLDWIDE" },
          s.jobs,
          new Date(s.checkedAt),
          async (m: string) => {
            throw Error(
              "SOURCE_REJECTED_" + (m.includes("cap") ? "CAP" : "SAFETY"),
            );
          },
        ),
    );
    log.sources.push({
      id: s.source.id,
      name: s.company.name,
      ...counts,
      newPublic: result.changed - counts.closed,
    });
    persist();
  }
  const finalized = await stage("finalize", "shared", () =>
    engine.finalizeIncremental(db),
  );
  log.eligibleTotal = finalized.eligibleJobs;
  const runClock = new Date().toISOString();
  const mirrorJobs = mirror
    .prepare("SELECT id, record_json FROM public_jobs")
    .all() as Array<{ id: string; record_json: string }>;
  const actualRows = mirrorJobs.map((row) => {
    const rec = JSON.parse(row.record_json);
    return { id: String(row.id), lastCheckedAt: rec.last_checked_at as string };
  });
  const freshnessCheck = assertFreshnessWindow(actualRows, runClock);
  if (freshnessCheck.staleIds.length || freshnessCheck.invalidIds.length) {
    throw Error("PUBLIC_FRESHNESS_CHECK_FAILED");
  }
  const existingForEligibility = (input.existingPublicJobs ?? []).map(
    (j: any) => ({
      id: String(j.id),
      sourceId: String(j.source_id),
      sourceJobId: String(j.source_job_id),
      status: String(j.status ?? "OPEN"),
      missingChecks: Number(j.missing_checks ?? 0),
      lastCheckedAt: j.last_checked_at,
    }),
  );
  const expectedEligibility = computeExpectedEligibleSet({
    existingJobs: existingForEligibility,
    incomingBoards: input.sources.map((s: any) => ({
      sourceId: s.source.id,
      checkedAt: s.checkedAt,
      complete: true,
      jobs: s.jobs.map((j: any) => ({
        id: String(j.id ?? `${s.source.id}:${j.source_job_id}`),
        sourceJobId: String(j.source_job_id),
      })),
    })),
    approvedSourceIds: DAY1.map((s) => s.id),
    now: runClock,
    maxEligible: MAX_ELIGIBLE_PUBLIC_JOBS,
  });
  const setCheck = verifyExactEligibilitySet(
    expectedEligibility.expectedIds,
    actualRows.map((r) => r.id),
    MAX_ELIGIBLE_PUBLIC_JOBS,
  );
  if (
    log.eligibleTotal !== actualRows.length ||
    log.eligibleTotal > MAX_ELIGIBLE_PUBLIC_JOBS ||
    !setCheck.ok
  ) {
    log.eligibilityDiff = setCheck;
    throw Error("ELIGIBLE_ID_SET_MISMATCH");
  }
  mirror.exec("COMMIT");
  // Preserve the exact raw changes privately, without rereading historical jobs.
  const rawDelta = trace.filter((s) =>
    /^(?:INSERT INTO|UPDATE) catalogue_(?:jobs|sources)\b/.test(s.sql),
  );
  for (const s of rawDelta) mirror.prepare(s.sql).run(...(s.args ?? []));
  if (mirror.prepare("PRAGMA integrity_check").get()!.integrity_check !== "ok")
    throw Error("LOCAL_MIRROR_INTEGRITY_FAILED");
  const localSource: any = {
    execute: async (s: any) => {
      const text = typeof s === "string" ? s : s.sql,
        args = typeof s === "string" ? [] : (s.args ?? []);
      return { rows: mirror!.prepare(text).all(...args) };
    },
  };
  await alive(
    backups.bootstrapBackupReplica(
      localSource,
      out + "/production-backup-replica.sqlite",
    ),
  );
  const backup = await alive(
    backups.dailyIncrementalBackup(
      localSource,
      out + "/production-backup-replica.sqlite",
      out + "/production-daily.jsonl.gz",
      day,
    ),
  );
  const restore = await alive(
    backups.restoreBackupReplica(
      out + "/production-daily.jsonl.gz",
      out + "/production-restore-check.sqlite",
    ),
  );
  log.backup = { ...backup, restore };
  const bytes = await readFile(out + "/production-daily.jsonl.gz");
  log.backup.storage = await alive(uploadVerified(stagingKey, bytes));
  log.backup.rawDelta = await alive(
    uploadVerified(
      "staging-runs/" + runId + "/raw-delta.json.gz",
      gzipSync(
        Buffer.from(
          JSON.stringify({
            approvedSourceIds: DAY1.map((s) => s.id),
            statements: rawDelta,
          }),
        ),
      ),
    ),
  );
  budget.phase = "shared";
  await bounded.execute("COMMIT");
  outer = false;
  log.committed = true;
  log.committedAt = new Date().toISOString();
  persist();
  await s3.send(
    new CopyObjectCommand({
      Bucket,
      Key: dailyKey,
      CopySource: Bucket + "/" + stagingKey,
      MetadataDirective: "COPY",
    }),
  );
  const head = await s3.send(new HeadObjectCommand({ Bucket, Key: dailyKey }));
  if (head.Metadata?.sha256 !== hash(bytes))
    throw Error("DAILY_BACKUP_PROMOTION_FAILED");
  log.backup.promoted = true;
  const purge = await stage("purge and warm", "shared", () =>
    engine.drainPurgeOutbox(
      db,
      async () => {
        budget.reserve(1200, 0);
        const r = await fetch(process.env.CATALOGUE_CACHE_PURGE_URL!, {
            method: "POST",
            headers: {
              authorization:
                "Bearer " + process.env.CATALOGUE_CACHE_PURGE_SECRET,
            },
            signal: AbortSignal.timeout(60000),
          }),
          body = await r.json();
        const p = body.prewarm;
        if (!p?.measurementKnown) {
          budget.charge(1200, 0);
          throw Error("WARM_USAGE_UNKNOWN");
        }
        budget.charge(p.knownRowsRead, 0);
        log.warmup = {
          status: r.status,
          ready: p.ready,
          requests: p.requests,
          rowsRead: p.knownRowsRead,
          ms: p.ms,
        };
        persist();
        if (!r.ok || !p.ready) throw Error("WARM_FAILED");
      },
      async (message: string) => {
        await deliverOperationalAlert(message, process.env);
      },
    ),
  );
  if (purge.failed) throw Error("PURGE_OR_WARM_FAILED");
  budget.phase = "shared";
  budget.reserve(100, 0);
  const at = Date.now(),
    verify = await fetch(
      "https://career-radar-eta.vercel.app/api/catalogue?action=jobs&sort=checked&limit=24",
      { signal: AbortSignal.timeout(15000) },
    ),
    page = await verify.json(),
    cache = verify.headers.get("x-vercel-cache"),
    read =
      cache === "HIT"
        ? 0
        : verify.headers.has("x-catalogue-rows-read")
          ? Number(verify.headers.get("x-catalogue-rows-read"))
          : NaN;
  if (!Number.isSafeInteger(read)) throw Error("FINAL_USAGE_UNKNOWN");
  budget.charge(read, 0);
  log.publicVerification = {
    status: verify.status,
    total: page.total,
    cache,
    ms: Date.now() - at,
    rowsRead: read,
  };
  if (!verify.ok || page.total !== log.eligibleTotal)
    throw Error("PUBLIC_VERIFICATION_FAILED");
  await raw.recovery.recordAwaitingConfirmation({
    runId,
    logJson: JSON.stringify(log),
  });
  armed = false;
  await usage(runId + "-database", raw.rowsRead, raw.measurementKnown);
  log.status = "completed_awaiting_confirmation";
  log.finishedAt = new Date().toISOString();
  log.sharedCostAllocation =
    "Actual shared finalize/warm costs allocated cumulatively by full-board job counts; direct source stages remain separately reported.";
  persist();
  await s3.send(
    new PutObjectCommand({
      Bucket,
      Key: "run-logs/" + day + "/" + runId + ".json",
      Body: Buffer.from(
        JSON.stringify(
          { ...log, budget: budget.used, total: budget.total() },
          null,
          2,
        ),
      ),
      ContentType: "application/json",
    }),
  );
  await deliverOperationalAlert(
    "CareerRadar Day 1 FINISHED. Meesho " +
      input.sources[0].jobs.length +
      ", InMobi " +
      input.sources[1].jobs.length +
      ", Sarvam AI " +
      input.sources[2].jobs.length +
      ". Eligible total " +
      log.eligibleTotal +
      ". No closures: " +
      log.sources.every((s: any) => s.closed === 0) +
      ". Reads " +
      budget.total().reads +
      ", writes " +
      budget.total().writes +
      ". Backup/restore and purge/warm passed. Scheduling stays OFF pending your confirmation.",
    process.env,
  );
  console.log(
    JSON.stringify({
      completed: true,
      finishedAt: log.finishedAt,
      eligibleTotal: log.eligibleTotal,
      sources: log.sources,
      budget: budget.used,
      total: budget.total(),
      backupVerified: true,
      warmup: log.warmup,
      publicVerification: log.publicVerification,
      scheduleInstalled: false,
      killSwitch: true,
      day2Approved: false,
    }),
  );
} catch (error: any) {
  // Never report a post-commit failure as a clean pre-commit rollback.
  log.status = log.committed ? "committed_incomplete" : "aborted";
  log.providerFailure = raw.lastFailure;
  log.measuredTotalIsLowerBound = !raw.measurementKnown;
  log.errors.push(
    /^[A-Z0-9_]+$/.test(error.message ?? "")
      ? error.message
      : "MANUAL_RUN_FAILED",
  );
  if (outer && !log.committed) {
    try {
      await raw.recovery.rollback();
      log.rolledBack = raw.lastRollbackStatus === "confirmed";
      if (!log.rolledBack) log.rollbackNeedsVerification = true;
    } catch {
      log.rolledBack = false;
      log.rollbackNeedsVerification = true;
    }
    outer = false;
  }
  try {
    if (controlReady && !raw.inTransaction)
      await raw.recovery.recordAbortState({
        runId,
        logJson: JSON.stringify(log),
      });
  } catch {
    log.killPersistFailed = true;
  }
  armed = false;
  budget.stopped = true;
  persist();
  try {
    await usage(runId + "-database", raw.rowsRead, raw.measurementKnown);
  } catch {
    log.usageReportFailed = true;
  }
  try {
    await deliverOperationalAlert(
      "CareerRadar Day 1 ABORTED. Kill switch ON; schedules OFF. Code " +
        log.errors.at(-1) +
        ". Committed " +
        log.committed +
        ". Reads " +
        budget.total().reads +
        ", writes " +
        budget.total().writes +
        ". No further source will run.",
      process.env,
    );
    log.alertSent = true;
  } catch {
    log.alertSent = false;
  }
  persist();
  console.log(
    JSON.stringify({
      completed: false,
      status: log.status,
      committed: log.committed,
      rolledBack: log.rolledBack,
      errors: log.errors,
      budget: budget.used,
      total: budget.total(),
      killSwitch: true,
      alertSent: log.alertSent,
      scheduleInstalled: false,
    }),
  );
  process.exitCode = 1;
} finally {
  mirror?.close();
  await raw.close();
}
