import { timingSafeEqual } from "node:crypto";
function alertText(s, threshold) {
  return `${threshold === "test" ? "TEST — " : ""}CareerRadar ${threshold === 50 ? "WARNING" : threshold === "test" ? "read-budget alert test" : "CRITICAL"}
Billing month: ${s.month}
Rows read: ${s.rowsRead.toLocaleString("en-US")}
Cap: ${s.cap.toLocaleString("en-US")}
Used: ${s.percentage.toFixed(2)}%${threshold === "test" ? "" : ` (threshold ${threshold}%)`}
Top 3 endpoints:
${s.topEndpoints.length ? s.topEndpoints.map((e, i) => `${i + 1}. ${e.endpoint}: ${e.rowsRead.toLocaleString("en-US")}`).join("\n") : "No reads recorded in this test."}`;
}
async function deliverReadAlert(summary, threshold, env, fetcher = fetch) {
  const text = alertText(summary, threshold);
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    try {
      const r = await fetcher(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
          signal: AbortSignal.timeout(1e4)
        }
      );
      if (r.ok && (await r.json()).ok === true) return "telegram";
    } catch {
    }
  }
  if (env.RESEND_API_KEY && env.ALERT_EMAIL_TO) {
    try {
      const r = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: "Bearer " + env.RESEND_API_KEY,
          "content-type": "application/json",
          "idempotency-key": `careerradar-${summary.month}-${threshold === "test" ? crypto.randomUUID() : threshold}`
        },
        body: JSON.stringify({
          from: env.ALERT_EMAIL_FROM?.trim() || "CareerRadar <onboarding@resend.dev>",
          to: [env.ALERT_EMAIL_TO],
          subject: `${threshold === "test" ? "TEST: " : ""}CareerRadar reads ${summary.percentage.toFixed(1)}%`,
          text
        }),
        signal: AbortSignal.timeout(1e4)
      });
      if (r.ok) return "resend";
    } catch {
    }
  }
  throw Error("ALERT_DELIVERY_FAILED_OR_UNCONFIGURED");
}
async function deliverOperationalAlert(message, env, fetcher = fetch) {
  const text = message.slice(0, 1200);
  if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    try {
      const r = await fetcher(
        `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text }),
          signal: AbortSignal.timeout(1e4)
        }
      );
      if (r.ok && (await r.json()).ok) return "telegram";
    } catch {
    }
  }
  if (env.RESEND_API_KEY && env.ALERT_EMAIL_TO) {
    try {
      const r = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: "Bearer " + env.RESEND_API_KEY,
          "content-type": "application/json"
        },
        body: JSON.stringify({
          from: env.ALERT_EMAIL_FROM || "CareerRadar <onboarding@resend.dev>",
          to: [env.ALERT_EMAIL_TO],
          subject: "CareerRadar operational alert",
          text
        }),
        signal: AbortSignal.timeout(1e4)
      });
      if (r.ok) return "resend";
    } catch {
    }
  }
  throw Error("OPERATIONAL_ALERT_DELIVERY_FAILED");
}
async function recordUsage(event, env = process.env, fetcher = fetch) {
  if (!/^[a-zA-Z0-9_-]{8,100}$/.test(event.requestId) || !/^\d{4}-\d{2}-\d{2}T/.test(event.at) || !Number.isFinite(Date.parse(event.at)) || !Number.isSafeInteger(event.rowsRead) || event.rowsRead < 0)
    throw Error("INVALID_USAGE_EVENT");
  const host = env.CATALOGUE_USAGE_SUPABASE_URL, token = env.CATALOGUE_USAGE_SUPABASE_SERVICE_KEY;
  if (!host || !token) throw Error("PRIVATE_USAGE_DATABASE_NOT_CONFIGURED");
  const url = new URL("/rest/v1/rpc/record_catalogue_usage", host);
  if (url.protocol !== "https:") throw Error("PRIVATE_HTTPS_REQUIRED");
  const month = event.at.slice(0, 7), baseline = month === env.TURSO_READ_BASELINE_MONTH ? Number(env.TURSO_READ_BASELINE ?? 0) : 0;
  if (!env.TURSO_READ_BASELINE_MONTH || !Number.isSafeInteger(baseline) || baseline < 0)
    throw Error("USAGE_BASELINE_REQUIRED");
  const action = /^[a-z0-9_/-]{1,80}$/.test(event.action) ? event.action : "other";
  let response;
  try {
    response = await fetcher(url, {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        apikey: token,
        "content-type": "application/json"
      },
      body: JSON.stringify({
        p_request_id: event.requestId,
        p_at: event.at,
        p_action: action,
        p_rows_read: event.rowsRead,
        p_partial: event.measurement === "partial",
        p_baseline: baseline,
        p_cap: Number(env.TURSO_MONTHLY_READ_CAP ?? 5e8)
      }),
      signal: AbortSignal.timeout(1e4)
    });
  } catch {
    throw Error("USAGE_DATABASE_REQUEST_FAILED");
  }
  if (!response.ok) throw Error("USAGE_DATABASE_REQUEST_FAILED");
  const result = await response.json();
  const summary = {
    month: result.month,
    rowsRead: Number(result.rowsRead),
    cap: Number(result.cap),
    percentage: Number(result.percentage),
    topEndpoints: result.topEndpoints
  };
  const delivered = [];
  const ack = async (threshold) => {
    try {
      const r = await fetcher(
        new URL("/rest/v1/rpc/ack_catalogue_usage_alert", host),
        {
          method: "POST",
          headers: {
            authorization: "Bearer " + token,
            apikey: token,
            "content-type": "application/json"
          },
          body: JSON.stringify({ p_month: month, p_threshold: threshold }),
          signal: AbortSignal.timeout(5e3)
        }
      );
      return !!r?.ok;
    } catch {
      return false;
    }
  };
  for (const threshold of result.claims ?? []) {
    if (threshold === 0) {
      await deliverOperationalAlert(
        "CareerRadar read measurements are incomplete. Keep updates disabled and reconcile provider usage.",
        env,
        fetcher
      );
      delivered.push({
        threshold,
        channel: "operational",
        acknowledged: await ack(threshold)
      });
    } else {
      const channel = await deliverReadAlert(summary, threshold, env, fetcher);
      delivered.push({
        threshold,
        channel,
        acknowledged: await ack(threshold)
      });
    }
  }
  return {
    accepted: true,
    duplicate: !!result.duplicate,
    rowsRead: summary.rowsRead,
    incomplete: !!result.incomplete,
    delivered
  };
}
let lastFailureAlert = 0;
async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  const fail = (status, error) => {
    res.statusCode = status;
    res.end(JSON.stringify({ error }));
  };
  if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED");
  const secret = process.env.CATALOGUE_ALERT_SECRET, provided = String(req.headers.authorization ?? "").replace(/^Bearer /, "");
  if (!secret) return fail(503, "NOT_CONFIGURED");
  const a = Buffer.from(secret), b = Buffer.from(provided);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    return fail(401, "UNAUTHORIZED");
  try {
    let text = req.body === void 0 ? "" : typeof req.body === "string" ? req.body : JSON.stringify(req.body);
    if (req.body === void 0)
      for await (const chunk of req) {
        text += String(chunk);
        if (text.length > 4096) throw Error();
      }
    if (text.length > 4096) throw Error();
    const event = JSON.parse(text);
    const result = await recordUsage(event);
    res.end(
      JSON.stringify({
        accepted: true,
        duplicate: result.duplicate,
        rowsRead: result.rowsRead,
        incomplete: result.incomplete
      })
    );
  } catch {
    if (Date.now() - lastFailureAlert > 6e5) {
      lastFailureAlert = Date.now();
      try {
        await deliverOperationalAlert(
          "CareerRadar usage ledger failed. Keep updates disabled and reconcile provider usage.",
          process.env
        );
      } catch {
      }
    }
    return fail(503, "USAGE_LEDGER_UNAVAILABLE_RETRY_SAME_REQUEST_ID");
  }
}
export {
  handler as default
};
