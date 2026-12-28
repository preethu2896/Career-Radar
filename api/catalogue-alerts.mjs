import { timingSafeEqual } from "node:crypto";
import { put, head } from "@vercel/blob";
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
async function claim(month, level) {
  const path = `catalogue-alert-receipts/${month}/${level}.json`;
  try {
    await put(
      path,
      JSON.stringify({ claimedAt: (/* @__PURE__ */ new Date()).toISOString(), month, level }),
      { access: "private", addRandomSuffix: false, allowOverwrite: false }
    );
    return true;
  } catch {
    try {
      await head(path);
      return false;
    } catch {
      throw Error("ALERT_RECEIPT_STORE_UNAVAILABLE");
    }
  }
}
function createCatalogueAlertEndpoint(options = {}) {
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    const fail = (status, code) => {
      res.statusCode = status;
      res.end(JSON.stringify({ error: code }));
    };
    if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED");
    const secret = process.env.CATALOGUE_ALERT_SECRET, provided = String(req.headers.authorization ?? "").replace(
      /^Bearer /,
      ""
    );
    if (!secret) return fail(503, "ALERT_ENDPOINT_NOT_CONFIGURED");
    const a = Buffer.from(secret), b = Buffer.from(provided);
    if (a.length !== b.length || !timingSafeEqual(a, b))
      return fail(401, "UNAUTHORIZED");
    let data;
    try {
      let text = "";
      if (req.body !== void 0) {
        text = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
      } else
        for await (const chunk of req) {
          text += String(chunk);
          if (text.length > 16e3) throw Error();
        }
      if (text.length > 16e3) throw Error();
      data = JSON.parse(text);
    } catch {
      return fail(400, "INVALID_REQUEST");
    }
    if (data.operation !== void 0) {
      if (!["PURGE_FAILED", "LAUNCH_CAP", "USAGE_LEDGER_FAILURE"].includes(
        data.operation
      ) || typeof data.message !== "string" || data.message.length > 1200)
        return fail(400, "INVALID_OPERATION_ALERT");
      try {
        const channel = await deliverOperationalAlert(
          "CareerRadar " + data.operation + "\n" + data.message,
          process.env
        );
        res.end(JSON.stringify({ operation: data.operation, channel }));
        return;
      } catch {
        return fail(503, "OPERATION_ALERT_FAILED");
      }
    }
    if (data.test !== true && !options.claim)
      return fail(410, "USE_WIRED_USAGE_LEDGER");
    const s = data.summary, cap = Number(process.env.TURSO_MONTHLY_READ_CAP ?? 5e8);
    if (!s || !/^\d{4}-\d{2}$/.test(s.month) || s.cap !== cap || !Number.isSafeInteger(s.rowsRead) || s.rowsRead < 0 || !Array.isArray(s.topEndpoints) || s.topEndpoints.length > 3 || s.topEndpoints.some(
      (e) => !/^[a-z0-9_/-]{1,80}$/.test(e.endpoint) || !Number.isSafeInteger(e.rowsRead) || e.rowsRead < 0
    ))
      return fail(400, "INVALID_SUMMARY");
    s.percentage = 100 * s.rowsRead / s.cap;
    if (!options.send && !(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID || process.env.RESEND_API_KEY && process.env.ALERT_EMAIL_TO))
      return fail(503, "ALERT_CHANNELS_NOT_CONFIGURED");
    const send = options.send ?? ((s2, l) => deliverReadAlert(s2, l, process.env));
    const delivered = [];
    try {
      if (data.test === true) {
        const channel = await send(s, "test");
        res.end(
          JSON.stringify({ test: true, channel, thresholdStateChanged: false })
        );
        return;
      }
      for (const level of [50, 80, 95])
        if (s.percentage >= level && await (options.claim ?? claim)(s.month, level)) {
          const channel = await send(s, level);
          delivered.push({ threshold: level, channel });
        }
      res.end(
        JSON.stringify({ month: s.month, rowsRead: s.rowsRead, delivered })
      );
    } catch {
      return fail(503, "ALERT_DELIVERY_OR_RECEIPT_FAILED_REVIEW_PENDING_CLAIM");
    }
  };
}
const catalogueAlertEndpoint = createCatalogueAlertEndpoint();
export {
  createCatalogueAlertEndpoint,
  catalogueAlertEndpoint as default
};
