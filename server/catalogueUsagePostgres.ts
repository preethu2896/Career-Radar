import {
  deliverReadAlert,
  deliverOperationalAlert,
  type ReadBudgetSummary,
} from "../supabase/functions/_shared/catalogueAlerts.ts";
export type UsageEvent = {
  requestId: string;
  at: string;
  action: string;
  rowsRead: number;
  measurement?: string;
};
export async function recordUsage(
  event: UsageEvent,
  env = process.env,
  fetcher: typeof fetch = fetch,
) {
  if (
    !/^[a-zA-Z0-9_-]{8,100}$/.test(event.requestId) ||
    !/^\d{4}-\d{2}-\d{2}T/.test(event.at) ||
    !Number.isFinite(Date.parse(event.at)) ||
    !Number.isSafeInteger(event.rowsRead) ||
    event.rowsRead < 0
  )
    throw Error("INVALID_USAGE_EVENT");
  const host = env.CATALOGUE_USAGE_SUPABASE_URL,
    token = env.CATALOGUE_USAGE_SUPABASE_SERVICE_KEY;
  if (!host || !token) throw Error("PRIVATE_USAGE_DATABASE_NOT_CONFIGURED");
  const url = new URL("/rest/v1/rpc/record_catalogue_usage", host);
  if (url.protocol !== "https:") throw Error("PRIVATE_HTTPS_REQUIRED");
  const month = event.at.slice(0, 7),
    baseline =
      month === env.TURSO_READ_BASELINE_MONTH
        ? Number(env.TURSO_READ_BASELINE ?? 0)
        : 0;
  if (
    !env.TURSO_READ_BASELINE_MONTH ||
    !Number.isSafeInteger(baseline) ||
    baseline < 0
  )
    throw Error("USAGE_BASELINE_REQUIRED");
  const action = /^[a-z0-9_/-]{1,80}$/.test(event.action) ? event.action : "other";
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        apikey: token,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        p_request_id: event.requestId,
        p_at: event.at,
        p_action: action,
        p_rows_read: event.rowsRead,
        p_partial: event.measurement === "partial",
        p_baseline: baseline,
        p_cap: Number(env.TURSO_MONTHLY_READ_CAP ?? 500000000),
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw Error("USAGE_DATABASE_REQUEST_FAILED");
  }
  if (!response.ok) throw Error("USAGE_DATABASE_REQUEST_FAILED");
  const result = await response.json();
  const summary: ReadBudgetSummary = {
    month: result.month,
    rowsRead: Number(result.rowsRead),
    cap: Number(result.cap),
    percentage: Number(result.percentage),
    topEndpoints: result.topEndpoints,
  };
  const delivered = [];
  const ack = async (threshold: number) => {
    try {
      const r = await fetcher(
        new URL("/rest/v1/rpc/ack_catalogue_usage_alert", host),
        {
          method: "POST",
          headers: {
            authorization: "Bearer " + token,
            apikey: token,
            "content-type": "application/json",
          },
          body: JSON.stringify({ p_month: month, p_threshold: threshold }),
          signal: AbortSignal.timeout(5000),
        },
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
        fetcher,
      );
      delivered.push({
        threshold,
        channel: "operational",
        acknowledged: await ack(threshold),
      });
    } else {
      const channel = await deliverReadAlert(summary, threshold, env, fetcher);
      delivered.push({
        threshold,
        channel,
        acknowledged: await ack(threshold),
      });
    }
  }
  return {
    accepted: true,
    duplicate: !!result.duplicate,
    rowsRead: summary.rowsRead,
    incomplete: !!result.incomplete,
    delivered,
  };
}
