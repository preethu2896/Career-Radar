/** Metered read/write adapter. The caller supplies credentials and authorization.
 * No retries: a failed request may already have executed. */
export function meteredCatalogueWriter(url: string, token: string) {
  const endpoint = new URL("/v2/pipeline", url.replace(/^libsql:/, "https:"));
  if (!(
    ["127.0.0.1", "localhost"].includes(endpoint.hostname) ||
    (endpoint.protocol === "https:" && endpoint.hostname.endsWith(".turso.io"))
  ))
    throw Error("INVALID_CATALOGUE_WRITER_TARGET");
  let measurementKnown = true;
  let firstFailure: { kind: string; code: string } | undefined;
  const safeCode = (v: unknown) =>
    typeof v === "string" && /^[A-Z0-9_]{1,80}$/.test(v) ? v : "UNCLASSIFIED";
  let inTransaction = false;
  let baton: string | undefined,
    reads = 0,
    writes = 0,
    bytes = 0;
  const arg = (v: any) =>
    v == null
      ? { type: "null" }
      : typeof v === "number"
        ? { type: Number.isInteger(v) ? "integer" : "float", value: String(v) }
        : { type: "text", value: String(v) };
  async function run(ss: any[]) {
    let kind = "network";
    try {
      if (ss.some((s) => /^BEGIN/i.test(s.sql))) inTransaction = true;
      const closing =
        !inTransaction || ss.some((s) => /^(COMMIT|ROLLBACK)/i.test(s.sql));
      const knownBefore = measurementKnown;
      measurementKnown = false;
      const r = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + token,
        },
        body: JSON.stringify({
          ...(baton ? { baton } : {}),
          requests: [
            ...ss.map((s) => ({
              type: "execute",
              stmt: {
                sql: s.sql,
                args: (s.args ?? []).map(arg),
                want_rows: true,
              },
            })),
            ...(closing ? [{ type: "close" }] : []),
          ],
        }),
        signal: AbortSignal.timeout(180000),
      });
      kind = "http";
      if (!r.ok) throw Error("CATALOGUE_WRITE_HTTP_" + r.status);
      kind = "decode";
      const text = await r.text();
      bytes += new TextEncoder().encode(text).length;
      const body = JSON.parse(text);
      baton = closing ? undefined : body.baton;
      if (closing) inTransaction = false;
      const results = [];
      if (!Array.isArray(body.results) || body.results.length < ss.length)
        throw Error("MISSING_STATEMENT_RESULTS");
      for (const item of (body.results ?? []).slice(0, ss.length)) {
        kind = "sql";
        if (item.type !== "ok")
          throw Error(
            safeCode(item.error?.code) === "UNCLASSIFIED"
              ? "CATALOGUE_WRITE_SQL_FAILED"
              : safeCode(item.error.code),
          );
        kind = "counters";
        const result = item.response.result;
        for (const name of ["rows_read", "rows_written"])
          if (
            result[name] == null ||
            !Number.isSafeInteger(Number(result[name])) ||
            Number(result[name]) < 0
          )
            throw Error("COUNTER_UNAVAILABLE");
        reads += Number(result.rows_read);
        writes += Number(result.rows_written);
        results.push({
          rows: result.rows.map((row: any[]) =>
            Object.fromEntries(
              result.cols.map((c: any, i: number) => [
                c.name,
                row[i].type === "null"
                  ? null
                  : ["integer", "float"].includes(row[i].type)
                    ? Number(row[i].value)
                    : row[i].value,
              ]),
            ),
          ),
        });
      }
      measurementKnown = knownBefore;
      return results;
    } catch (error: any) {
      firstFailure ??= {
        kind,
        code: safeCode(error?.cause?.code ?? error?.code ?? error?.message),
      };
      throw error;
    }
  }
  const adapter: any = {
    get lastFailure() {
      return firstFailure;
    },
    get measurementKnown() {
      return measurementKnown;
    },
    get rowsRead() {
      return reads;
    },
    get rowsWritten() {
      return writes;
    },
    get responseBytes() {
      return bytes;
    },
    execute: async (s: any) =>
      (await run([typeof s === "string" ? { sql: s } : s]))[0],
    batch: run,
    transaction: async () => {
      await run([{ sql: "BEGIN IMMEDIATE" }]);
      return {
        execute: adapter.execute,
        batch: run,
        commit: async () => {
          await run([{ sql: "COMMIT" }]);
        },
        rollback: async () => {
          await run([{ sql: "ROLLBACK" }]);
        },
      };
    },
    close: async () => {
      if (baton)
        await fetch(endpoint, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: "Bearer " + token,
          },
          body: JSON.stringify({ baton, requests: [{ type: "close" }] }),
        });
    },
  };
  return adapter;
}
