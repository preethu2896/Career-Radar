import { usageAlerts } from "../supabase/functions/_shared/catalogueCrawlPlan.ts";
const index = process.argv.indexOf("--rows-read");
if (index < 0)
  throw Error(
    "Supply provider-observed --rows-read <number>. This never queries jobs.",
  );
const reads = Number(process.argv[index + 1]),
  cap = Number(process.env.TURSO_MONTHLY_READ_CAP ?? 500000000);
const alerts = usageAlerts(reads, cap);
for (const alert of alerts) console.warn(JSON.stringify(alert));
console.log(
  JSON.stringify({
    reads,
    cap,
    alerts: alerts.length,
    delivery: "structured console; no automatic schedule enabled",
  }),
);
