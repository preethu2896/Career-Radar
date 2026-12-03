import type { IncomingMessage, ServerResponse } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { deliverOperationalAlert } from "../supabase/functions/_shared/catalogueAlerts.ts";
import { recordUsage } from "./catalogueUsagePostgres.ts";
let lastFailureAlert = 0;
export default async function handler(
  req: IncomingMessage & { body?: any },
  res: ServerResponse,
) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  const fail = (status: number, error: string) => {
    res.statusCode = status;
    res.end(JSON.stringify({ error }));
  };
  if (req.method !== "POST") return fail(405, "METHOD_NOT_ALLOWED");
  const secret = process.env.CATALOGUE_ALERT_SECRET,
    provided = String(req.headers.authorization ?? "").replace(/^Bearer /, "");
  if (!secret) return fail(503, "NOT_CONFIGURED");
  const a = Buffer.from(secret),
    b = Buffer.from(provided);
  if (a.length !== b.length || !timingSafeEqual(a, b))
    return fail(401, "UNAUTHORIZED");
  try {
    let text =
      req.body === undefined
        ? ""
        : typeof req.body === "string"
          ? req.body
          : JSON.stringify(req.body);
    if (req.body === undefined)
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
        incomplete: result.incomplete,
      }),
    );
  } catch {
    if (Date.now() - lastFailureAlert > 600000) {
      lastFailureAlert = Date.now();
      try {
        await deliverOperationalAlert(
          "CareerRadar usage ledger failed. Keep updates disabled and reconcile provider usage.",
          process.env,
        );
      } catch {}
    }
    return fail(503, "USAGE_LEDGER_UNAVAILABLE_RETRY_SAME_REQUEST_ID");
  }
}
