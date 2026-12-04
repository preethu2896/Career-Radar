import { AsyncLocalStorage } from "node:async_hooks";
import { channel } from "node:diagnostics_channel";
type Trace = {
  start: number;
  connectStart?: number;
  connected?: number;
  sent?: number;
  headers?: number;
};
const scope = new AsyncLocalStorage<Trace>();
for (const [name, key] of [
  ["undici:client:beforeConnect", "connectStart"],
  ["undici:client:connected", "connected"],
  ["undici:request:bodySent", "sent"],
  ["undici:request:headers", "headers"],
] as const)
  channel(name).subscribe(() => {
    const trace = scope.getStore();
    if (trace && trace[key] === undefined)
      trace[key] = performance.now() - trace.start;
  });
/** Numeric durations only; never stores URL, host, IP, headers, credentials or query text. */
export async function timedCatalogueFetch(
  fetcher: typeof fetch,
  input: URL,
  options: RequestInit,
) {
  const trace: Trace = { start: performance.now() };
  const response = await scope.run(trace, () => fetcher(input, options));
  const metrics: Record<string, number> = {
    origin_headers: performance.now() - trace.start,
  };
  if (trace.connected !== undefined && trace.connectStart !== undefined)
    metrics.origin_connect = trace.connected - trace.connectStart;
  if (trace.sent !== undefined) metrics.origin_send = trace.sent;
  if (trace.headers !== undefined && trace.sent !== undefined)
    metrics.origin_wait = trace.headers - trace.sent;
  return { response, metrics };
}
