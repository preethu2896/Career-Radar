/** Read-only HTTP transport. Counters are provider rows_read, never returned rows. */
export function meteredCatalogueReader(
  url: string,
  token: string,
  fetcher: typeof fetch = fetch,
) {
  const endpoint = new URL(url.replace(/^libsql:/, "https:"));
  endpoint.pathname = "/v2/pipeline";
  let measurementKnown = true;
  const statementMs: number[] = [];
  let reads = 0,
    statements = 0,
    bytes = 0;
  return {
    get statementMs() {
      return [...statementMs];
    },
    get databaseMs() {
      return statementMs.reduce((a, b) => a + b, 0);
    },
    get measurementKnown() {
      return measurementKnown;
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
    async execute(statement: string | { sql: string; args?: any[] }) {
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
      const knownBefore = measurementKnown;
      measurementKnown = false;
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
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok)
        throw Object.assign(Error("CATALOGUE_HTTP_" + r.status), {
          code: r.status === 429 ? "BLOCKED" : "UPSTREAM",
        });
      const rawBody = await r.text();
      bytes += new TextEncoder().encode(rawBody).length;
      const body = JSON.parse(rawBody),
        response = body.results?.[0];
      if (response?.type !== "ok")
        throw Object.assign(Error("CATALOGUE_SQL_FAILED"), {
          code: response?.error?.code,
        });
      const result = response.response.result,
        n = Number(result.rows_read);
      if (!Number.isSafeInteger(n) || n < 0)
        throw Error("ROWS_READ_UNAVAILABLE");
      statementMs.push(performance.now() - started);
      reads += n;
      measurementKnown = knownBefore;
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
    },
  };
}
