export type OriginUsage = {
  requestId: string;
  at: string;
  action: string;
  rowsRead: number;
  measurement?: string;
};
/** Retry the same id: the durable receiver deduplicates it before counting. */
export async function reportOriginUsage(
  event: OriginUsage,
  env: { get: (k: string) => string | undefined },
  fetcher: typeof fetch = fetch,
) {
  const configured = env.get("CATALOGUE_ALERT_ENDPOINT"),
    secret = env.get("CATALOGUE_ALERT_SECRET");
  if (!configured || !secret) {
    console.error(
      JSON.stringify({
        event: "usage_delivery_unconfigured",
        requestId: event.requestId,
      }),
    );
    return false;
  }
  const url = new URL(configured);
  if (url.protocol !== "https:") throw Error("USAGE_HTTPS_REQUIRED");
  url.pathname = "/api/catalogue-usage";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetcher(url, {
        method: "POST",
        headers: {
          authorization: "Bearer " + secret,
          "content-type": "application/json",
        },
        body: JSON.stringify(event),
        signal: AbortSignal.timeout(7000),
      });
      if (r.ok) return true;
    } catch {}
    if (attempt < 2)
      await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
  }
  console.error(
    JSON.stringify({
      event: "usage_delivery_failed",
      requestId: event.requestId,
      action: event.action,
      knownRowsRead: event.rowsRead,
      requiresReconciliation: true,
    }),
  );
  return false;
}
export function queueOriginUsage(
  event: OriginUsage,
  env: { get: (k: string) => string | undefined },
) {
  const task = reportOriginUsage(event, env);
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(task);
  else return task;
}
