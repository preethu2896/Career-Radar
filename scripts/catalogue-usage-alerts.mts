import { deliverReadAlert } from "../supabase/functions/_shared/catalogueAlerts.ts";
import { recordUsage } from "../server/catalogueUsagePostgres.ts";
const month = new Date().toISOString().slice(0, 7),
  cap = Number(process.env.TURSO_MONTHLY_READ_CAP ?? 500000000),
  baseline =
    month === process.env.TURSO_READ_BASELINE_MONTH
      ? Number(process.env.TURSO_READ_BASELINE ?? 0)
      : 0,
  summary = {
    month,
    cap,
    rowsRead: baseline,
    percentage: (100 * baseline) / cap,
    topEndpoints: baseline
      ? [{ endpoint: "before_ledger", rowsRead: baseline }]
      : [],
  };
if (process.argv.includes("--test")) {
  if (process.argv.includes("--remote")) {
    const endpoint = process.env.CATALOGUE_ALERT_ENDPOINT,
      secret = process.env.CATALOGUE_ALERT_SECRET;
    if (!endpoint || !secret) throw Error("PRIVATE_REMOTE_CONFIG_REQUIRED");
    const r = await fetch(endpoint, {
      method: "POST",
      headers: {
        authorization: "Bearer " + secret,
        "content-type": "application/json",
      },
      body: JSON.stringify({ test: true, summary }),
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok) throw Error("REMOTE_TEST_ALERT_FAILED_" + r.status);
    const value = await r.json();
    console.log(
      JSON.stringify({
        test: true,
        channel: value.channel,
        thresholdStateChanged: false,
      }),
    );
  } else {
    const channel = await deliverReadAlert(summary, "test", process.env);
    console.log(
      JSON.stringify({ test: true, channel, thresholdStateChanged: false }),
    );
  }
} else if (process.argv.includes("--check-wired")) {
  const result = await recordUsage({
    requestId: "usage-check-" + crypto.randomUUID(),
    at: new Date().toISOString(),
    action: "usage_check",
    rowsRead: 0,
  });
  console.log(
    JSON.stringify({
      ...result,
      cap,
      percentage: (100 * result.rowsRead) / cap,
      source: "private-postgres-live-ledger",
      productionTursoReads: 0,
    }),
  );
} else
  throw Error(
    "Use --test or --check-wired. Manual JSONL totals are retired to avoid double-counting the baseline and duplicate threshold alerts.",
  );
