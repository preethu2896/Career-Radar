export type MeasurementState = "complete" | "partial" | "unknown";

export type OriginUsage = {
  requestId: string;
  at: string;
  action: string;
  rowsRead: number;
  measurement?: MeasurementState | string;
};

export type SettleableReader = {
  waitForSettled: (
    timeoutMs?: number,
    options?: { seal?: boolean | undefined },
  ) => Promise<{
    settled: boolean;
    inFlight: number;
    measurementKnown: boolean;
    measurementStatus: MeasurementState;
    knownRowsRead: number;
  }>;
};

const MAX_SEEN_REQUEST_IDS = 2000;
const seenRequestIds = new Set<string>();

function markRequestReported(requestId: string, dedupeSet: Set<string>): boolean {
  if (dedupeSet.has(requestId)) return false;
  if (dedupeSet.size >= MAX_SEEN_REQUEST_IDS) {
    const oldest = dedupeSet.values().next().value;
    if (oldest !== undefined) dedupeSet.delete(oldest);
  }
  dedupeSet.add(requestId);
  return true;
}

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
      measurement: event.measurement ?? "unknown",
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

/**
 * Waits for all tracked reader operations to settle (bounded by timeoutMs),
 * takes the final monotonic measurement snapshot, deduplicates by requestId,
 * and reports usage via EdgeRuntime.waitUntil (or returns the promise in Node).
 */
export function queueSettledOriginUsage(
  opts: {
    requestId: string;
    action: string;
    reader: SettleableReader;
    env: { get: (k: string) => string | undefined };
    timeoutMs?: number | undefined;
    fetcher?: typeof fetch | undefined;
    dedupeSet?: Set<string> | undefined;
    at?: string | undefined;
  },
): Promise<boolean> | void {
  const dedupe = opts.dedupeSet ?? seenRequestIds;
  if (!markRequestReported(opts.requestId, dedupe)) {
    return;
  }
  const task = (async () => {
    try {
      const settled = await opts.reader.waitForSettled(opts.timeoutMs ?? 5000, {
        seal: true,
      });
      const measurement: MeasurementState = !settled.settled
        ? settled.knownRowsRead > 0
          ? "partial"
          : "unknown"
        : settled.measurementStatus;
      return await reportOriginUsage(
        {
          requestId: opts.requestId,
          at: opts.at ?? new Date().toISOString(),
          action: opts.action,
          rowsRead: settled.knownRowsRead,
          measurement,
        },
        opts.env,
        opts.fetcher,
      );
    } catch {
      console.error(
        JSON.stringify({
          event: "usage_settlement_failed",
          requestId: opts.requestId,
          action: opts.action,
          measurement: "unknown",
          requiresReconciliation: true,
        }),
      );
      return false;
    }
  })();
  const runtime = (globalThis as any).EdgeRuntime;
  if (runtime?.waitUntil) {
    runtime.waitUntil(task);
    return;
  }
  return task;
}
