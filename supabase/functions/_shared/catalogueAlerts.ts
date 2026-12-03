export type ReadUsageEntry = {
  at: string;
  rowsRead: number;
  requestId?: string;
  endpoint?: string;
  action?: string;
  measurement?: string;
};
export type ReadBudgetSummary = {
  month: string;
  rowsRead: number;
  cap: number;
  percentage: number;
  topEndpoints: Array<{ endpoint: string; rowsRead: number }>;
};
export function summarizeReadLedger(
  entries: ReadUsageEntry[],
  month: string,
  cap = 500000000,
): ReadBudgetSummary {
  if (!/^\d{4}-\d{2}$/.test(month) || !Number.isSafeInteger(cap) || cap < 1)
    throw Error("INVALID_READ_BUDGET");
  const seen = new Set<string>(),
    endpoints = new Map<string, number>();
  let rowsRead = 0;
  for (const e of entries) {
    if (!/^\d{4}-\d{2}-\d{2}T/.test(e.at) || !Number.isFinite(Date.parse(e.at)))
      throw Error("INVALID_LEDGER_TIMESTAMP");
    if (!e.at.startsWith(month + "-")) continue;
    if (
      !Number.isSafeInteger(e.rowsRead) ||
      e.rowsRead < 0 ||
      e.measurement === "partial"
    )
      throw Error("INCOMPLETE_USAGE_LEDGER");
    if (e.requestId && seen.has(e.requestId)) continue;
    if (e.requestId) seen.add(e.requestId);
    rowsRead += e.rowsRead;
    const action = e.action ?? e.endpoint ?? "unknown",
      name = [
        "jobs",
        "job",
        "companies",
        "company",
        "facets",
        "company_facets",
        "counts",
        "company_activity",
        "rebuild",
        "backup",
        "access",
        "ingest",
      ].includes(action)
        ? action
        : "other";
    endpoints.set(name, (endpoints.get(name) ?? 0) + e.rowsRead);
  }
  return {
    month,
    rowsRead,
    cap,
    percentage: (100 * rowsRead) / cap,
    topEndpoints: [...endpoints]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([endpoint, n]) => ({ endpoint, rowsRead: n })),
  };
}
export function alertText(s: ReadBudgetSummary, threshold: number | "test") {
  return `${threshold === "test" ? "TEST — " : ""}CareerRadar ${threshold === 50 ? "WARNING" : threshold === "test" ? "read-budget alert test" : "CRITICAL"}\nBilling month: ${s.month}\nRows read: ${s.rowsRead.toLocaleString("en-US")}\nCap: ${s.cap.toLocaleString("en-US")}\nUsed: ${s.percentage.toFixed(2)}%${threshold === "test" ? "" : ` (threshold ${threshold}%)`}\nTop 3 endpoints:\n${s.topEndpoints.length ? s.topEndpoints.map((e, i) => `${i + 1}. ${e.endpoint}: ${e.rowsRead.toLocaleString("en-US")}`).join("\n") : "No reads recorded in this test."}`;
}
type Env = Record<string, string | undefined>;
/** Sends no URLs, account contacts, credentials or query text. Telegram errors
 * are intentionally not rethrown: their request URL contains the bot token. */
export async function deliverReadAlert(
  summary: ReadBudgetSummary,
  threshold: number | "test",
  env: Env,
  fetcher: typeof fetch = fetch,
): Promise<"telegram" | "resend"> {
  const text = alertText(summary, threshold);
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    try {
      const r = await fetcher(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
          signal: AbortSignal.timeout(10000),
        },
      );
      if (r.ok && (await r.json()).ok === true) return "telegram";
    } catch {}
  }
  if (env.RESEND_API_KEY && env.ALERT_EMAIL_TO) {
    try {
      const r = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: "Bearer " + env.RESEND_API_KEY,
          "content-type": "application/json",
          "idempotency-key": `careerradar-${summary.month}-${threshold === "test" ? crypto.randomUUID() : threshold}`,
        },
        body: JSON.stringify({
          from:
            env.ALERT_EMAIL_FROM?.trim() ||
            "CareerRadar <onboarding@resend.dev>",
          to: [env.ALERT_EMAIL_TO],
          subject: `${threshold === "test" ? "TEST: " : ""}CareerRadar reads ${summary.percentage.toFixed(1)}%`,
          text,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (r.ok) return "resend";
    } catch {}
  }
  throw Error("ALERT_DELIVERY_FAILED_OR_UNCONFIGURED");
}
export async function runReadAlerts(
  s: ReadBudgetSummary,
  sent: number[],
  send: (level: number) => Promise<string>,
) {
  const delivered: Array<{ threshold: number; channel: string }> = [];
  for (const level of [50, 80, 95])
    if (s.percentage >= level && !sent.includes(level)) {
      try {
        delivered.push({ threshold: level, channel: await send(level) });
      } catch {
        throw Object.assign(Error("ALERT_DELIVERY_FAILED"), { delivered });
      }
    }
  return delivered;
}

export async function deliverOperationalAlert(
  message: string,
  env: Record<string, string | undefined>,
  fetcher: typeof fetch = fetch,
) {
  const text = message.slice(0, 1200);
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    try {
      const r = await fetcher(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
          signal: AbortSignal.timeout(10000),
        },
      );
      if (r.ok && (await r.json()).ok) return "telegram";
    } catch {}
  }
  if (env.RESEND_API_KEY && env.ALERT_EMAIL_TO) {
    try {
      const r = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: "Bearer " + env.RESEND_API_KEY,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from: env.ALERT_EMAIL_FROM || "CareerRadar <onboarding@resend.dev>",
          to: [env.ALERT_EMAIL_TO],
          subject: "CareerRadar operational alert",
          text,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (r.ok) return "resend";
    } catch {}
  }
  throw Error("OPERATIONAL_ALERT_DELIVERY_FAILED");
}
