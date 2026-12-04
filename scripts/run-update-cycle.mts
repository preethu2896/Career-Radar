throw Error("LEGACY_RUNNER_DISABLED_USE_APPROVED_DAY1_MANUAL_RUNNER");
import { meteredCatalogueWriter } from "../supabase/functions/_shared/catalogueWriteTransport.ts";
import { recordUsage } from "../server/catalogueUsagePostgres.ts";
const arg = (k: string) => {
    const i = process.argv.indexOf(k);
    return i < 0 ? undefined : process.argv[i + 1];
  },
  execute = process.argv.includes("--execute"),
  max = Number(arg("--max-sources") ?? 3);
if (![3, 10, 50, 200].includes(max))
  throw Error("EXPLICIT_RAMP_STAGE_REQUIRED");
if (
  execute &&
  (process.env.CATALOGUE_UPDATES_ENABLED !== "true" ||
    process.env.CATALOGUE_UPDATES_KILL_SWITCH !== "false")
)
  throw Error("OPERATOR_MUST_ARM_GATES_MANUALLY");
const endpoint = process.env.CATALOGUE_SYNC_ENDPOINT,
  secret = process.env.JOB_SYNC_SECRET;
if (!endpoint || !secret) throw Error("PRIVATE_SYNC_CONFIGURATION_REQUIRED");
const db = meteredCatalogueWriter(
  process.env.TURSO_DATABASE_URL!,
  process.env.TURSO_AUTH_TOKEN!,
);
const registered = Number(
  (
    await db.execute({
      sql: "SELECT count(*) AS n FROM public_source_checkpoints",
    })
  ).rows[0].n,
);
await db.close();
const usage = await recordUsage({
  requestId: "cycle-preflight-" + crypto.randomUUID(),
  at: new Date().toISOString(),
  action: "ingest",
  rowsRead: db.rowsRead,
});
if (
  usage.incomplete ||
  usage.rowsRead >=
    Math.min(
      125000000,
      Number(process.env.TURSO_MONTHLY_READ_CAP ?? 500000000) * 0.8,
    )
)
  throw Error("USAGE_HEALTH_ABORT");
if (registered !== max)
  throw Error("REGISTERED_SOURCE_COUNT_DOES_NOT_MATCH_RAMP_STAGE");
let after = "",
  checked = 0,
  changed = 0,
  reads = db.rowsRead,
  writes = 0;
for (let page = 0; page <= Math.ceil(max / 2); page++) {
  const url = new URL(endpoint);
  if (url.protocol !== "https:") throw Error("HTTPS_REQUIRED");
  if (!execute) url.searchParams.set("dryRun", "1");
  if (after) url.searchParams.set("after", after);
  const r = await fetch(url, {
    method: "POST",
    headers: { authorization: "Bearer " + secret },
    signal: AbortSignal.timeout(150000),
  });
  if (!r.ok) throw Error("UPDATE_GATE_OR_SOURCE_CYCLE_FAILED_" + r.status);
  const b = await r.json();
  reads += Number(b.rowsRead ?? 0);
  writes += Number(b.rowsWritten ?? 0);
  checked += b.checked;
  changed += Number(b.changedJobs ?? 0);
  if (b.failed || checked > max || changed > 500 || reads > 250000)
    throw Error("RAMP_ABORT_BEFORE_FINALIZE");
  if (!b.checked || !b.nextAfter) break;
  if (b.nextAfter === after) throw Error("SOURCE_CURSOR_STALLED");
  after = b.nextAfter;
}
if (execute) {
  const url = new URL(endpoint);
  url.searchParams.set("finalize", "1");
  const r = await fetch(url, {
    method: "POST",
    headers: { authorization: "Bearer " + secret },
    signal: AbortSignal.timeout(150000),
  });
  if (!r.ok) throw Error("FINALIZE_FAILED");
  const b = await r.json();
  reads += Number(b.rowsRead ?? 0);
  writes += Number(b.rowsWritten ?? 0);
  if (b.purge?.failed) throw Error("PURGE_RETRY_PENDING_ABORT_RAMP");
}
console.log(
  JSON.stringify({
    execute,
    checked,
    changed,
    rowsRead: reads,
    rowsWritten: writes,
    cronInstalled: false,
  }),
);
