export type MeasurementStatus = "complete" | "partial" | "unknown";

export type SettledReaderState = {
  settled: boolean;
  inFlight: number;
  measurementKnown: boolean;
  measurementStatus: MeasurementStatus;
  knownRowsRead: number;
};

export function isStrictNonNegativeSafeInt(value: unknown): value is number {
  if (value == null || typeof value === "boolean" || value === "") return false;
  if (typeof value === "number")
    return Number.isFinite(value) && Number.isSafeInteger(value) && value >= 0;
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number(value);
    return (
      Number.isFinite(parsed) && Number.isSafeInteger(parsed) && parsed >= 0
    );
  }
  return false;
}

/** Read-only HTTP transport. Counters are provider rows_read, never returned rows. */
export function meteredCatalogueReader(
  url: string,
  token: string,
  fetcher: typeof fetch = fetch,
  options: { requestTimeoutMs?: number | undefined } = {},
) {
  const endpoint = new URL(url.replace(/^libsql:/, "https:"));
  endpoint.pathname = "/v2/pipeline";
  const requestTimeoutMs = options.requestTimeoutMs ?? 20000;

  // Monotonic latch: once true, never resets back to false.
  let unknownFailure = false;
  let sealed = false;
  let inFlight = 0;
  const pending = new Set<Promise<void>>();
  const statementMs: number[] = [];
  let reads = 0,
    statements = 0,
    bytes = 0;

  const getStatus = (): MeasurementStatus => {
    if (!unknownFailure) return "complete";
    return reads > 0 ? "partial" : "unknown";
  };

  return {
    get statementMs() {
      return [...statementMs];
    },
    get databaseMs() {
      return statementMs.reduce((a, b) => a + b, 0);
    },
    get unknownFailure() {
      return unknownFailure;
    },
    get sealed() {
      return sealed;
    },
    seal() {
      sealed = true;
    },
    get measurementKnown() {
      return !unknownFailure;
    },
    get measurementStatus(): MeasurementStatus {
      return getStatus();
    },
    get inFlight() {
      return inFlight;
    },
    get pendingCount() {
      return pending.size;
    },
    get knownRowsRead() {
      return reads;
    },
    get rowsRead() {
      return reads;
    },
    get responseBytes() {
      return bytes;
    },
    get statements() {
      return statements;
    },
    async waitForSettled(
      timeoutMs = 5000,
      settleOptions: { seal?: boolean | undefined } = {},
    ): Promise<SettledReaderState> {
      if (settleOptions.seal) sealed = true;
      const deadline = Date.now() + Math.max(0, timeoutMs);
      while (pending.size > 0) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
          unknownFailure = true;
          return {
            settled: false,
            inFlight,
            measurementKnown: false,
            measurementStatus: getStatus(),
            knownRowsRead: reads,
          };
        }
        const snapshot = [...pending];
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timedOut = await Promise.race([
          Promise.allSettled(snapshot).then(() => false),
          new Promise<boolean>((resolve) => {
            timer = setTimeout(() => resolve(true), remaining);
          }),
        ]);
        if (timer !== undefined) clearTimeout(timer);
        if (timedOut && pending.size > 0) {
          unknownFailure = true;
          return {
            settled: false,
            inFlight,
            measurementKnown: false,
            measurementStatus: getStatus(),
            knownRowsRead: reads,
          };
        }
      }
      return {
        settled: true,
        inFlight,
        measurementKnown: !unknownFailure,
        measurementStatus: getStatus(),
        knownRowsRead: reads,
      };
    },
    async execute(
      statement: string | { sql: string; args?: any[] },
      execOptions: { signal?: AbortSignal | undefined } = {},
    ) {
      if (sealed) {
        throw Error("READER_SEALED");
      }
      const s = typeof statement === "string" ? { sql: statement } : statement;
      if (!/^\s*(SELECT|WITH|EXPLAIN)\b/i.test(s.sql))
        throw Error("READ_ONLY_TRANSPORT");
      const arg = (v: any) =>
        v === null
          ? { type: "null" }
          : typeof v === "number"
            ? {
                type: Number.isInteger(v) ? "integer" : "float",
                value: String(v),
              }
            : { type: "text", value: String(v) };
      const started = performance.now();
      inFlight++;
      const timeoutSignal = AbortSignal.timeout(requestTimeoutMs);
      const signal = execOptions.signal
        ? AbortSignal.any([timeoutSignal, execOptions.signal])
        : timeoutSignal;

      const task = (async () => {
        try {
          const r = await fetcher(endpoint, {
            method: "POST",
            headers: {
              authorization: "Bearer " + token,
              "content-type": "application/json",
            },
            body: JSON.stringify({
              requests: [
                {
                  type: "execute",
                  stmt: {
                    sql: s.sql,
                    args: (s.args ?? []).map(arg),
                    want_rows: true,
                  },
                },
                { type: "close" },
              ],
            }),
            signal,
          });
          if (!r.ok) {
            unknownFailure = true;
            throw Object.assign(Error("CATALOGUE_HTTP_" + r.status), {
              code: r.status === 429 ? "BLOCKED" : "UPSTREAM",
            });
          }
          const rawBody = await r.text();
          bytes += new TextEncoder().encode(rawBody).length;
          const body = JSON.parse(rawBody),
            response = body.results?.[0];
          const maybeResult = response?.response?.result;
          // Retain valid lower-bound counter even if the statement reported failure.
          if (maybeResult && isStrictNonNegativeSafeInt(maybeResult.rows_read)) {
            const partialReads = Number(maybeResult.rows_read);
            if (response?.type !== "ok") {
              reads += partialReads;
              unknownFailure = true;
              throw Object.assign(Error("CATALOGUE_SQL_FAILED"), {
                code: response?.error?.code,
              });
            }
          }
          if (response?.type !== "ok") {
            unknownFailure = true;
            throw Object.assign(Error("CATALOGUE_SQL_FAILED"), {
              code: response?.error?.code,
            });
          }
          const result = response.response?.result;
          if (!result || !isStrictNonNegativeSafeInt(result.rows_read)) {
            unknownFailure = true;
            throw Error("ROWS_READ_UNAVAILABLE");
          }
          const n = Number(result.rows_read);
          statementMs.push(performance.now() - started);
          reads += n;
          statements++;
          const decode = (v: any) =>
            v.type === "null"
              ? null
              : ["integer", "float"].includes(v.type)
                ? Number(v.value)
                : v.value;
          return {
            rows: result.rows.map((row: any[]) =>
              Object.fromEntries(
                result.cols.map((c: any, i: number) => [c.name, decode(row[i])]),
              ),
            ),
            rowsRead: n,
          };
        } catch (error) {
          unknownFailure = true;
          throw error;
        }
      })();

      const tracked: Promise<void> = task.then(
        () => undefined,
        () => undefined,
      );
      pending.add(tracked);
      tracked.finally(() => {
        pending.delete(tracked);
        inFlight--;
      });
      return task;
    },
  };
}
