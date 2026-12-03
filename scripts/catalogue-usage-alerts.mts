import {
  readFile,
  writeFile,
  rename,
  mkdir,
  open,
  unlink,
} from "node:fs/promises";
import { dirname } from "node:path";
import {
  summarizeReadLedger,
  deliverReadAlert,
} from "../supabase/functions/_shared/catalogueAlerts.ts";
const arg = (k: string) => {
    const i = process.argv.indexOf(k);
    const v = i < 0 ? undefined : process.argv[i + 1];
    return v && !v.startsWith("--") ? v : undefined;
  },
  test = process.argv.includes("--test");
const month = process.argv.includes("--month")
    ? arg("--month")!
    : new Date().toISOString().slice(0, 7),
  cap = Number(process.env.TURSO_MONTHLY_READ_CAP ?? 500000000);
if (!test && !process.argv.includes("--ledger"))
  throw Error("A complete rowsRead JSONL ledger is required.");
const entries = process.argv.includes("--ledger")
  ? (await readFile(arg("--ledger")!, "utf8"))
      .split("\n")
      .filter((s) => s.trim())
      .map((s) => JSON.parse(s))
  : [];
const summary = summarizeReadLedger(entries, month, cap);
if (process.argv.includes("--remote")) {
  const endpoint = process.env.CATALOGUE_ALERT_ENDPOINT,
    secret = process.env.CATALOGUE_ALERT_SECRET;
  if (!endpoint || !secret)
    throw Error(
      "Configure CATALOGUE_ALERT_ENDPOINT and CATALOGUE_ALERT_SECRET privately.",
    );
  const url = new URL(endpoint);
  if (
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(url.hostname)
  )
    throw Error("HTTPS_REQUIRED");
  const r = await fetch(url, {
    method: "POST",
    headers: {
      authorization: "Bearer " + secret,
      "content-type": "application/json",
    },
    body: JSON.stringify({ test, summary }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw Error("REMOTE_ALERT_SEND_FAILED_" + r.status);
  console.log(JSON.stringify(await r.json()));
  process.exit(0);
}
if (test) {
  const channel = await deliverReadAlert(summary, "test", process.env);
  console.log(
    JSON.stringify({
      test: true,
      channel,
      month,
      thresholdStateChanged: false,
    }),
  );
  process.exit(0);
}
if (!process.argv.includes("--state"))
  throw Error(
    "Use --state <persistent-private-path>. Vercel /tmp is not durable.",
  );
const path = arg("--state")!,
  lock = path + ".lock";
await mkdir(dirname(path), { recursive: true });
// Exclusive lock prevents simultaneous local runs sending the same threshold.
// A crashed lock requires manual inspection/removal; never blindly steal it.
const handle = await open(lock, "wx", 0o600);
let states: Record<string, number[]> = {};
try {
  try {
    states = JSON.parse(await readFile(path, "utf8"));
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
  }
  const save = async () => {
    await writeFile(path + ".tmp", JSON.stringify(states), { mode: 0o600 });
    await rename(path + ".tmp", path);
  };
  const delivered = [];
  // Persist a claim BEFORE delivery. A failed/crashed delivery stays claimed and
  // requires manual review, preventing automatic duplicate Telegram messages.
  for (const level of [50, 80, 95])
    if (summary.percentage >= level && !(states[month] ?? []).includes(level)) {
      states[month] = [...(states[month] ?? []), level];
      await save();
      try {
        delivered.push({
          threshold: level,
          channel: await deliverReadAlert(summary, level, process.env),
        });
      } catch {
        throw Error("ALERT_DELIVERY_FAILED_REVIEW_PENDING_CLAIM");
      }
    }
  console.log(
    JSON.stringify({ ...summary, delivered, scheduleEnabled: false }),
  );
} finally {
  await handle.close();
  await unlink(lock);
}
