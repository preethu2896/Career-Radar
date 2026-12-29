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

export function meteredCatalogueWriter(
  url: string,
  token: string,
  fetcher: typeof fetch = fetch,
) {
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
  // Poisoned after any unknown/ambiguous failure; blocks all ordinary SQL before dispatch.
  let writerBlocked = false;
  let lastCommitStatus: CommitStatus = "none";
  let lastRollbackStatus: RollbackStatus = "none";
  let firstFailure: { kind: string; code: string } | undefined;
  const safeCode = (v: unknown) =>
    typeof v === "string" && /^[A-Z0-9_]{1,80}$/.test(v) ? v : "UNCLASSIFIED";
  let inTransaction = false;
  let activeTxId: symbol | undefined;
  let baton: string | undefined,
    reads = 0,
    writes = 0,
    bytes = 0;

  // FIFO promise-chain mutex: failed operations reject their own caller without
  // breaking queue settlement for subsequent permitted cleanup/recovery calls.
  let queueTail: Promise<void> = Promise.resolve();
  function enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const runTask = queueTail.then(fn, fn);
    queueTail = runTask.then(
      () => undefined,
      () => undefined,
    );
    return runTask;
  }

  type RunMode = "ordinary" | "rollback" | "recovery_control";

  async function runUnlocked(
    ssRaw: PipelineStatement[],
    mode: RunMode = "ordinary",
    ownerTxId?: symbol,
  ) {
    if (!Array.isArray(ssRaw)) throw Error("INVALID_BATCH_STATEMENTS");
    if (ssRaw.length === 0) return [];
    const ss = ssRaw.map(normalizeStatement);
    const isExplicitRollback =
      ss.length === 1 && /^ROLLBACK\b/i.test(ss[0]!.sql.trim());
    const isCommit = ss.some((s) => /^COMMIT\b/i.test(s.sql.trim()));
    const beginsTx = ss.some((s) => /^BEGIN\b/i.test(s.sql.trim()));

    // Recheck poisoned state immediately before dispatch (covers already-queued calls).
    if (mode === "ordinary" && writerBlocked && !isExplicitRollback) {
      throw Error("WRITER_AMBIGUOUS_STATE");
    }
    if (mode === "recovery_control" && inTransaction) {
      throw Error("RECOVERY_CONTROL_FORBIDDEN_IN_TRANSACTION");
    }
    if (
      mode === "ordinary" &&
      activeTxId !== undefined &&
      ownerTxId !== activeTxId &&
      !isExplicitRollback
    ) {
      throw Error("TRANSACTION_IN_PROGRESS");
    }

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
      const r = await fetcher(endpoint, {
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
      if (closing) {
        inTransaction = false;
        activeTxId = undefined;
      }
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

  const run = (ssRaw: PipelineStatement[], ownerTxId?: symbol) =>
    enqueue(() => runUnlocked(ssRaw, "ordinary", ownerTxId));

  // Narrowly scoped, fixed-SQL recovery-control methods derived from surviving
  // scripts/day1-manual.mts (lines 194, 628, 707). No generic SQL escape hatch.
  // Never clears measurementKnown or poisoned state.
  const recovery = {
    readControlState: () =>
      enqueue(async () => {
        if (inTransaction) throw Error("RECOVERY_CONTROL_FORBIDDEN_IN_TRANSACTION");
        return (
          await runUnlocked(
            [
              {
                sql: "SELECT kill_switch,run_id FROM catalogue_day1_control WHERE id=1",
                args: [],
              },
            ],
            "recovery_control",
          )
        )[0];
      }),
    recordAbortState: (input: { runId: string; logJson: string }) =>
      enqueue(async () => {
        if (
          typeof input?.runId !== "string" ||
          input.runId.length === 0 ||
          input.runId.length > 120 ||
          typeof input?.logJson !== "string"
        ) {
          throw Error("INVALID_RECOVERY_CONTROL_ARGS");
        }
        return (
          await runUnlocked(
            [
              {
                sql: "UPDATE catalogue_day1_control SET kill_switch=1,status='aborted',log_json=? WHERE id=1 AND run_id=?",
                args: [input.logJson, input.runId],
              },
            ],
            "recovery_control",
          )
        )[0];
      }),
    recordAwaitingConfirmation: (input: { runId: string; logJson: string }) =>
      enqueue(async () => {
        if (
          typeof input?.runId !== "string" ||
          input.runId.length === 0 ||
          input.runId.length > 120 ||
          typeof input?.logJson !== "string"
        ) {
          throw Error("INVALID_RECOVERY_CONTROL_ARGS");
        }
        return (
          await runUnlocked(
            [
              {
                sql: "UPDATE catalogue_day1_control SET kill_switch=1,status='awaiting_first_run_confirmation',log_json=? WHERE id=1 AND run_id=?",
                args: [input.logJson, input.runId],
              },
            ],
            "recovery_control",
          )
        )[0];
      }),
    rollback: () =>
      enqueue(async () => {
        return (await runUnlocked([{ sql: "ROLLBACK" }], "rollback"))[0];
      }),
  };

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
    get poisoned() {
      return writerBlocked;
    },
    get inTransaction() {
      return inTransaction;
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
    recovery,
    execute: async (s: PipelineStatement) => (await run([s]))[0],
    batch: (ss: PipelineStatement[]) => run(ss),
    transaction: async () => {
      const txId = Symbol("tx");
      await enqueue(async () => {
        if (writerBlocked) throw Error("WRITER_AMBIGUOUS_STATE");
        if (activeTxId !== undefined) throw Error("TRANSACTION_IN_PROGRESS");
        await runUnlocked([{ sql: "BEGIN IMMEDIATE" }], "ordinary", txId);
        activeTxId = txId;
      });
      return {
        execute: async (s: PipelineStatement) => (await run([s], txId))[0],
        batch: (ss: PipelineStatement[]) => run(ss, txId),
        commit: async () => {
          await run([{ sql: "COMMIT" }], txId);
        },
        rollback: async () => {
          await enqueue(() => runUnlocked([{ sql: "ROLLBACK" }], "rollback", txId));
        },
      };
    },
    close: async () => {
      await enqueue(async () => {
        if (baton) {
          const b = baton;
          baton = undefined;
          inTransaction = false;
          activeTxId = undefined;
          try {
            await fetcher(endpoint, {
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
      });
    },
  };
  return adapter;
}
