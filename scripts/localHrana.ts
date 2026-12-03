/** Local-only metered read/write adapter for rebuild benchmarks. Never loads
 * production credentials. Counters are libSQL rows_read/rows_written. */
export function localHrana(url: string) {
  const endpoint = new URL("/v2/pipeline", url);
  if (!["127.0.0.1", "localhost"].includes(endpoint.hostname))
    throw Error("LOCALHOST_ONLY");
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
    if (ss.some((s) => /^BEGIN/i.test(s.sql))) inTransaction = true;
    const closing =
      !inTransaction || ss.some((s) => /^(COMMIT|ROLLBACK)/i.test(s.sql));
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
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
    if (!r.ok)
      throw Error(
        "LOCAL_HTTP_" + r.status + ":" + (await r.text()).slice(0, 500),
      );
    const text = await r.text();
    bytes += new TextEncoder().encode(text).length;
    const body = JSON.parse(text);
    baton = closing ? undefined : body.baton;
    if (closing) inTransaction = false;
    const results = [];
    for (const item of (body.results ?? []).slice(0, ss.length)) {
      if (item.type !== "ok")
        throw Error("LOCAL_SQL_" + JSON.stringify(item.error));
      const result = item.response.result;
      for (const name of ["rows_read", "rows_written"])
        if (!Number.isSafeInteger(Number(result[name])))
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
    return results;
  }
  const adapter: any = {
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
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ baton, requests: [{ type: "close" }] }),
        });
    },
  };
  return adapter;
}
