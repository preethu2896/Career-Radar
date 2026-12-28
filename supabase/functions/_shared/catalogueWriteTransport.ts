/** Metered read/write adapter. The caller supplies credentials and authorization.
 * No retries: a failed request may already have executed.
 *
 * SQLite / libSQL limitation:
 * - While a BEGIN IMMEDIATE transaction holds the writer lock, an external
 *   kill-switch write can block until the transaction completes or rolls back.
 * - An in-flight COMMIT has an unavoidable ambiguity window: if transport fails
 *   during COMMIT, the commit outcome is ambiguous and must NOT be retried.
 */

export const MAX_BATCH_SIZE = 25;
export const MAX_BATCH_BYTES = 1_000_000;

export type PipelineStatement = string | { sql: string; args?: any[] };
export type CommitStatus = "none" | "confirmed" | "ambiguous" | "failed";
export type RollbackStatus = "none" | "confirmed" | "failed";

const utf8Encoder = new TextEncoder();

export function normalizeStatement(s: PipelineStatement): {
  sql: string;
  args: any[];
} {
  return typeof s === "string"
    ? { sql: s, args: [] }
    : { sql: s.sql, args: s.args ?? [] };
}

function encodeArg(v: any) {
  return v == null
    ? { type: "null" }
    : typeof v === "number"
      ? { type: Number.isInteger(v) ? "integer" : "float", value: String(v) }
      : { type: "text", value: String(v) };
}

export function buildPipelinePayload(
  statements: PipelineStatement[],
  options: { baton?: string | undefined; closing?: boolean | undefined } = {},
) {
  return {
    ...(options.baton ? { baton: options.baton } : {}),
    requests: [
      ...statements.map((raw) => {
        const s = normalizeStatement(raw);
        return {
          type: "execute",
          stmt: {
            sql: s.sql,
            args: s.args.map(encodeArg),
            want_rows: true,
          },
        };
      }),
      ...(options.closing ? [{ type: "close" }] : []),
    ],
  };
}

/** Measures the exact serialized UTF-8 byte length including /v2/pipeline overhead. */
export function measureBatchPayloadBytes(
  statements: PipelineStatement[],
  options: { baton?: string | undefined; closing?: boolean | undefined } = {},
): number {
  return utf8Encoder.encode(
    JSON.stringify(buildPipelinePayload(statements, options)),
  ).length;
}

/**
 * Splits statements into bounded chunks preserving exact order and parameter bindings.
 * Rejects any single statement that cannot fit within maxBytes (including protocol overhead).
 */
export function splitBoundedChunks<T extends PipelineStatement>(
  statements: T[],
  options: {
    maxSize?: number | undefined;
    maxBytes?: number | undefined;
    baton?: string | undefined;
    closing?: boolean | undefined;
  } = {},
): T[][] {
  if (!Array.isArray(statements)) throw Error("INVALID_BATCH_STATEMENTS");
  if (statements.length === 0) return [];
  const maxSize = options.maxSize ?? MAX_BATCH_SIZE;
  const maxBytes = options.maxBytes ?? MAX_BATCH_BYTES;
  if (!Number.isSafeInteger(maxSize) || maxSize <= 0)
    throw Error("INVALID_MAX_BATCH_SIZE");
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0)
    throw Error("INVALID_MAX_BATCH_BYTES");

  const payloadOpts = { baton: options.baton, closing: options.closing };
  const chunks: T[][] = [];
  let current: T[] = [];

  for (const stmt of statements) {
    const singleBytes = measureBatchPayloadBytes([stmt], payloadOpts);
    if (singleBytes > maxBytes) throw Error("STATEMENT_TOO_LARGE");

    if (current.length === 0) {
      current.push(stmt);
      continue;
    }

    const candidate = [...current, stmt];
    if (
      candidate.length > maxSize ||
      measureBatchPayloadBytes(candidate, payloadOpts) > maxBytes
    ) {
      chunks.push(current);
      current = [stmt];
    } else {
      current.push(stmt);
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function isValidCounter(value: unknown): value is number {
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

export function meteredCatalogueWriter(url: string, token: string) {
  const endpoint = new URL("/v2/pipeline", url.replace(/^libsql:/, "https:"));
  if (
    !(
      ["127.0.0.1", "localhost"].includes(endpoint.hostname) ||
      (endpoint.protocol === "https:" && endpoint.hostname.endsWith(".turso.io"))
    )
  )
    throw Error("INVALID_CATALOGUE_WRITER_TARGET");

  // Monotonic failure latch (true -> false only; never reset by overlapping calls).
  let measurementKnown = true;
  // Minimal R3B prerequisite: block subsequent ordinary writes after ambiguous/unknown failure.
  // Full FIFO mutex and recovery-control SQL allowlist belong to R3C.
  let writerBlocked = false;
  let lastCommitStatus: CommitStatus = "none";
  let lastRollbackStatus: RollbackStatus = "none";
  let firstFailure: { kind: string; code: string } | undefined;
  const safeCode = (v: unknown) =>
    typeof v === "string" && /^[A-Z0-9_]{1,80}$/.test(v) ? v : "UNCLASSIFIED";
  let inTransaction = false;
  let baton: string | undefined,
    reads = 0,
    writes = 0,
    bytes = 0;

  async function run(ssRaw: PipelineStatement[]) {
    if (!Array.isArray(ssRaw)) throw Error("INVALID_BATCH_STATEMENTS");
    if (ssRaw.length === 0) return [];
    const ss = ssRaw.map(normalizeStatement);
    const isExplicitRollback =
      ss.length === 1 && /^ROLLBACK\b/i.test(ss[0]!.sql.trim());
    const isCommit = ss.some((s) => /^COMMIT\b/i.test(s.sql.trim()));

    if (writerBlocked && !isExplicitRollback) {
      throw Error("WRITER_AMBIGUOUS_STATE");
    }

    const beginsTx = ss.some((s) => /^BEGIN\b/i.test(s.sql.trim()));
    const txAfterStart = inTransaction || beginsTx;
    const closing =
      !txAfterStart ||
      ss.some((s) => /^(COMMIT|ROLLBACK)\b/i.test(s.sql.trim()));

    // Enforce bounded batch size & exact UTF-8 serialized payload BEFORE dispatch.
    if (ss.length > MAX_BATCH_SIZE) throw Error("BATCH_SIZE_LIMIT_EXCEEDED");
    const serializedBody = JSON.stringify(
      buildPipelinePayload(ss, { baton, closing }),
    );
    if (utf8Encoder.encode(serializedBody).length > MAX_BATCH_BYTES)
      throw Error("BATCH_BYTES_LIMIT_EXCEEDED");

    let kind = "network";
    let dispatched = false;
    try {
      if (beginsTx) inTransaction = true;
      dispatched = true;
      if (isCommit) lastCommitStatus = "ambiguous";
      const r = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + token,
        },
        body: serializedBody,
        signal: AbortSignal.timeout(180000),
      });
      kind = "http";
      if (!r.ok) {
        measurementKnown = false;
        writerBlocked = true;
        if (isExplicitRollback) lastRollbackStatus = "failed";
        if (isCommit) lastCommitStatus = "ambiguous";
        throw Error("CATALOGUE_WRITE_HTTP_" + r.status);
      }
      kind = "decode";
      const text = await r.text();
      bytes += utf8Encoder.encode(text).length;
      const body = JSON.parse(text);
      baton = closing ? undefined : body.baton;
      if (closing) inTransaction = false;
      const results = [];
      if (!Array.isArray(body.results) || body.results.length < ss.length) {
        measurementKnown = false;
        writerBlocked = true;
        if (isExplicitRollback) lastRollbackStatus = "failed";
        if (isCommit) lastCommitStatus = "ambiguous";
        throw Error("MISSING_STATEMENT_RESULTS");
      }
      for (const item of body.results.slice(0, ss.length)) {
        kind = "sql";
        if (item?.type !== "ok") {
          measurementKnown = false;
          writerBlocked = true;
          if (isExplicitRollback) lastRollbackStatus = "failed";
          if (isCommit) lastCommitStatus = "failed";
          throw Error(
            safeCode(item?.error?.code) === "UNCLASSIFIED"
              ? "CATALOGUE_WRITE_SQL_FAILED"
              : safeCode(item.error.code),
          );
        }
        kind = "counters";
        const result = item.response?.result;
        if (!result) {
          measurementKnown = false;
          writerBlocked = true;
          throw Error("COUNTER_UNAVAILABLE");
        }
        for (const name of ["rows_read", "rows_written"]) {
          if (!isValidCounter(result[name])) {
            measurementKnown = false;
            writerBlocked = true;
            if (isCommit) lastCommitStatus = "ambiguous";
            throw Error("COUNTER_UNAVAILABLE");
          }
        }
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
      if (isCommit) lastCommitStatus = "confirmed";
      if (isExplicitRollback) lastRollbackStatus = "confirmed";
      return results;
    } catch (error: any) {
      if (dispatched) {
        measurementKnown = false;
        writerBlocked = true;
        if (isExplicitRollback && lastRollbackStatus !== "confirmed")
          lastRollbackStatus = "failed";
        if (isCommit && lastCommitStatus === "ambiguous") {
          // Retain ambiguous status: network/decode/counter error during COMMIT
          // leaves final DB state unknown until verified out-of-band.
        }
      }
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
    get writerBlocked() {
      return writerBlocked;
    },
    get lastCommitStatus() {
      return lastCommitStatus;
    },
    get lastRollbackStatus() {
      return lastRollbackStatus;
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
    execute: async (s: PipelineStatement) => (await run([s]))[0],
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
      if (baton) {
        const b = baton;
        baton = undefined;
        try {
          await fetch(endpoint, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: "Bearer " + token,
            },
            body: JSON.stringify({ baton: b, requests: [{ type: "close" }] }),
          });
        } catch {
          // Do not mask primary errors during cleanup.
        }
      }
    },
  };
  return adapter;
}
