import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { put, head } from "@vercel/blob";
import {
  deliverReadAlert,
  deliverOperationalAlert,
  type ReadBudgetSummary,
} from "../supabase/functions/_shared/catalogueAlerts.js";
async function claim(month: string, level: number) {
  const path = `catalogue-alert-receipts/${month}/${level}.json`;
  try {
    await put(
      path,
      JSON.stringify({ claimedAt: new Date().toISOString(), month, level }),
      { access: "private", addRandomSuffix: false, allowOverwrite: false },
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
export function createCatalogueAlertEndpoint(
  options: {
    claim?: (month: string, level: number) => Promise<boolean>;
    send?: (s: ReadBudgetSummary, level: number | "test") => Promise<string>;
  } = {},
) {
  return async (req: IncomingMessage & { body?: any }, res: ServerResponse) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    const fail = (status: number, code: string) => {
      res.statusCode = status;
      res.end(JSON.stringify({ error: code }));
    };
    if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED");
    const secret = process.env.CATALOGUE_ALERT_SECRET,
      provided = String(req.headers.authorization ?? "").replace(
        /^Bearer /,
        "",
      );
    if (!secret) return fail(503, "ALERT_ENDPOINT_NOT_CONFIGURED");
    const a = Buffer.from(secret),
      b = Buffer.from(provided);
    if (a.length !== b.length || !timingSafeEqual(a, b))
      return fail(401, "UNAUTHORIZED");
    let data: any;
    try {
      let text = "";
      if (req.body !== undefined) {
        text =
          typeof req.body === "string" ? req.body : JSON.stringify(req.body);
      } else
        for await (const chunk of req) {
          text += String(chunk);
          if (text.length > 16000) throw Error();
        }
      if (text.length > 16000) throw Error();
      data = JSON.parse(text);
    } catch {
      return fail(400, "INVALID_REQUEST");
    }
    if (data.operation !== undefined) {
      if (
        !["PURGE_FAILED", "LAUNCH_CAP", "USAGE_LEDGER_FAILURE"].includes(
          data.operation,
        ) ||
        typeof data.message !== "string" ||
        data.message.length > 1200
      )
        return fail(400, "INVALID_OPERATION_ALERT");
      try {
        const channel = await deliverOperationalAlert(
          "CareerRadar " + data.operation + "\n" + data.message,
          process.env,
        );
        res.end(JSON.stringify({ operation: data.operation, channel }));
        return;
      } catch {
        return fail(503, "OPERATION_ALERT_FAILED");
      }
    }
    if (data.test !== true && !options.claim)
      return fail(410, "USE_WIRED_USAGE_LEDGER");
    const s: ReadBudgetSummary = data.summary,
      cap = Number(process.env.TURSO_MONTHLY_READ_CAP ?? 500000000);
    if (
      !s ||
      !/^\d{4}-\d{2}$/.test(s.month) ||
      s.cap !== cap ||
      !Number.isSafeInteger(s.rowsRead) ||
      s.rowsRead < 0 ||
      !Array.isArray(s.topEndpoints) ||
      s.topEndpoints.length > 3 ||
      s.topEndpoints.some(
        (e) =>
          !/^[a-z0-9_/-]{1,80}$/.test(e.endpoint) ||
          !Number.isSafeInteger(e.rowsRead) ||
          e.rowsRead < 0,
      )
    )
      return fail(400, "INVALID_SUMMARY");
    s.percentage = (100 * s.rowsRead) / s.cap;
    if (
      !options.send &&
      !(
        (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) ||
        (process.env.RESEND_API_KEY && process.env.ALERT_EMAIL_TO)
      )
    )
      return fail(503, "ALERT_CHANNELS_NOT_CONFIGURED");
    const send =
      options.send ?? ((s, l) => deliverReadAlert(s, l, process.env));
    const delivered = [];
    try {
      if (data.test === true) {
        const channel = await send(s, "test");
        res.end(
          JSON.stringify({ test: true, channel, thresholdStateChanged: false }),
        );
        return;
      }
      for (const level of [50, 80, 95])
        if (
          s.percentage >= level &&
          (await (options.claim ?? claim)(s.month, level))
        ) {
          const channel = await send(s, level);
          delivered.push({ threshold: level, channel });
        }
      res.end(
        JSON.stringify({ month: s.month, rowsRead: s.rowsRead, delivered }),
      );
    } catch {
      return fail(503, "ALERT_DELIVERY_OR_RECEIPT_FAILED_REVIEW_PENDING_CLAIM");
    }
  };
}
export default createCatalogueAlertEndpoint();
