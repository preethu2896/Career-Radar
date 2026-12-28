export const DAY1 = [
  {
    id: "69ad198e-39cc-4d97-be89-5fb94233c997",
    name: "Meesho",
    provider: "LEVER",
    reads: 4000,
    writes: 11000,
  },
  {
    id: "e367c903-b665-4ada-8f4e-d8e3906d23a0",
    name: "InMobi",
    provider: "GREENHOUSE",
    reads: 4000,
    writes: 12000,
  },
  {
    id: "812e70f2-f8e9-42fa-9200-1c73fa5c8c38",
    name: "Sarvam AI",
    provider: "ASHBY",
    reads: 3000,
    writes: 9000,
  },
] as const;
export class Day1Budget {
  phase = "prep";
  weights = DAY1.map(() => 1);
  used: Record<string, { reads: number; writes: number }> = Object.fromEntries(
    ["prep", ...DAY1.map((s) => s.id)].map((id) => [
      id,
      { reads: 0, writes: 0 },
    ]),
  );
  stopped = false;
  sharedAllocatedR = [0, 0, 0];
  sharedAllocatedW = [0, 0, 0];
  assertSource(id: string) {
    if (!DAY1.some((s) => s.id === id)) throw Error("UNAPPROVED_SOURCE");
  }
  distribute(n: number, base: number[]) {
    const next = [...base],
      sum = this.weights.reduce((a, b) => a + b, 0);
    let total = base.reduce((a, b) => a + b, 0);
    for (let k = 0; k < n; k++) {
      total++;
      let best = 0;
      for (let i = 1; i < next.length; i++)
        if (
          (total * this.weights[i]!) / sum - next[i]! >
          (total * this.weights[best]!) / sum - next[best]!
        )
          best = i;
      next[best]!++;
    }
    return next.map((v, i) => v - base[i]!);
  }
  amounts(r: number, w: number) {
    if (this.phase === "shared") {
      const rs = this.distribute(r, this.sharedAllocatedR),
        ws = this.distribute(w, this.sharedAllocatedW);
      return DAY1.map((s, i) => ({ id: s.id, reads: rs[i]!, writes: ws[i]! }));
    }
    if (this.phase !== "prep") this.assertSource(this.phase);
    return [{ id: this.phase, reads: r, writes: w }];
  }
  reserve(r: number, w: number) {
    if (this.stopped) throw Error("RUN_KILLED");
    for (const d of this.amounts(r, w)) {
      const cap =
        d.id === "prep"
          ? { reads: 1970, writes: 460 }
          : DAY1.find((s) => s.id === d.id)!;
      if (
        this.used[d.id]!.reads + d.reads >= cap.reads ||
        this.used[d.id]!.writes + d.writes >= cap.writes
      ) {
        this.stopped = true;
        throw Error(
          "BUDGET_RESERVATION_HARD_STOP_" +
            (d.id === "prep"
              ? "PREP"
              : DAY1.find((s) => s.id === d.id)!.name.toUpperCase()),
        );
      }
    }
  }
  charge(r: number, w: number) {
    if (
      !Number.isSafeInteger(r) ||
      !Number.isSafeInteger(w) ||
      r < 0 ||
      w < 0
    ) {
      this.stopped = true;
      throw Error("UNKNOWN_USAGE_HARD_STOP");
    }
    const allocations = this.amounts(r, w);
    if (this.phase === "shared")
      for (let i = 0; i < 3; i++) {
        this.sharedAllocatedR[i]! += allocations[i]!.reads;
        this.sharedAllocatedW[i]! += allocations[i]!.writes;
      }
    for (const d of allocations) {
      this.used[d.id]!.reads += d.reads;
      this.used[d.id]!.writes += d.writes;
      const cap =
        d.id === "prep"
          ? { reads: 2000, writes: 500 }
          : DAY1.find((s) => s.id === d.id)!;
      if (
        this.used[d.id]!.reads >= cap.reads ||
        this.used[d.id]!.writes >= cap.writes
      )
        this.stopped = true;
    }
    const total = this.total();
    if (total.reads >= 13000 || total.writes >= 32500) this.stopped = true;
    if (this.stopped) throw Error("CEILING_REACHED_RUN_KILLED");
  }
  total() {
    return Object.values(this.used).reduce(
      (a, v) => ({ reads: a.reads + v.reads, writes: a.writes + v.writes }),
      { reads: 0, writes: 0 },
    );
  }
}
/** Reject unknown operations. Reserve a conservative statement envelope BEFORE sending it.
 * Read pages are keyset/PK bounded; no raw historical scans or index builds are allowed. */
export function statementEnvelope(
  sql: string,
  args: any[] = [],
): [number, number] {
  const s = sql.replace(/\s+/g, " ").trim();
  if (/^(BEGIN|COMMIT|ROLLBACK)\b/.test(s)) return [2, 2];
  if (
    /^CREATE TABLE IF NOT EXISTS public_/.test(s) ||
    /^CREATE TABLE IF NOT EXISTS catalogue_day1_/.test(s)
  )
    return [12, 20];
  if (/^SELECT .* FROM sqlite_master/.test(s)) return [200, 0];
  if (/^SELECT count\(\*\) AS n FROM public_jobs/.test(s)) return [60, 0];
  if (/^SELECT count\(\*\) AS n FROM public_source_checkpoints/.test(s))
    return [10, 0];
  if (/^SELECT/.test(s)) {
    if (/\bFROM catalogue_jobs\b/.test(s)) {
      if (!/WHERE (?:j\.)?source_id=\?/.test(s))
        throw Error("HISTORICAL_SCAN_FORBIDDEN");
      return [320, 0];
    }
    if (/\bFROM public_pending_jobs\b/.test(s)) return [320, 0];
    const limit = s.match(/LIMIT (\d+)/);
    if (limit) return [Number(limit[1]) * 3 + 12, 0];
    if (
      / WHERE (?:[a-z]\.)?(?:id|key|rowid)=\?/.test(s) ||
      / WHERE id=1/.test(s)
    )
      return [8, 0];
    if (/WHERE id IN/.test(s)) return [args.length * 4 + 12, 0];
    if (/FROM public_jobs WHERE source_id=/.test(s)) return [220, 0];
    if (
      /FROM public_incremental_runtime/.test(s) ||
      /FROM public_catalogue_state/.test(s) ||
      /FROM public_rowid_sequence/.test(s)
    )
      return [8, 0];
  }
  if (/^(INSERT INTO|UPDATE) catalogue_jobs\b/.test(s)) return [80, 2000];
  if (/^(INSERT INTO|UPDATE|DELETE FROM) public_jobs\b/.test(s))
    return [40, 256];
  if (/^(INSERT INTO|UPDATE|DELETE FROM) public_companies\b/.test(s))
    return [40, 256];
  if (/^(INSERT INTO|UPDATE|DELETE FROM) public_sets\b/.test(s)) return [12, 8];
  if (/^DELETE FROM public_pending_jobs/.test(s)) return [400, 800];
  if (
    /^(INSERT INTO|UPDATE|DELETE FROM) (?:public_|catalogue_meta|catalogue_sources|catalogue_day1_)/.test(
      s,
    )
  )
    return [20, 32];
  throw Error("UNREVIEWED_SQL_HARD_STOP");
}
export const BATCH_READ_RESERVATION = 1200;
export const BATCH_WRITE_RESERVATION = 4000;

export type TransactionHooks = {
  beforeBatch?: (info: {
    index: number;
    total: number;
    statements: number;
  }) => void | Promise<void>;
  beforeCommit?: () => void | Promise<void>;
  isAborted?: () => boolean;
};

export type TransactionOutcome<T> = {
  status: "confirmed_commit";
  value: T;
  measurementKnown: boolean;
};

export class TransactionError extends Error {
  readonly outcome:
    | "confirmed_rollback"
    | "failed_transaction"
    | "ambiguous_commit";
  readonly rollbackConfirmed: boolean;
  readonly measurementKnown: boolean;
  readonly causeError: unknown;
  constructor(
    message: string,
    outcome: "confirmed_rollback" | "failed_transaction" | "ambiguous_commit",
    opts: {
      rollbackConfirmed?: boolean;
      measurementKnown?: boolean;
      cause?: unknown;
    } = {},
  ) {
    super(message);
    this.name = "TransactionError";
    this.outcome = outcome;
    this.rollbackConfirmed = !!opts.rollbackConfirmed;
    this.measurementKnown = opts.measurementKnown !== false;
    this.causeError = opts.cause;
  }
}

import { splitBoundedChunks } from "./catalogueWriteTransport.ts";

/**
 * Runs fn inside a single BEGIN IMMEDIATE transaction with abort & commit hooks.
 * Never silently splits a transaction into independent commits.
 *
 * SQLite limitation: an external kill-switch write can block while BEGIN IMMEDIATE
 * holds the writer lock; an in-flight COMMIT has an unavoidable ambiguity window.
 */
export async function inTransaction<T>(
  db: {
    transaction: () => Promise<{
      execute: (s: any) => Promise<any>;
      batch: (ss: any[]) => Promise<any[]>;
      commit: () => Promise<void>;
      rollback: () => Promise<void>;
    }>;
    measurementKnown?: boolean;
    lastCommitStatus?: string;
  },
  fn: (tx: any) => Promise<T>,
  hooks: TransactionHooks = {},
): Promise<TransactionOutcome<T>> {
  if (hooks.isAborted?.()) {
    throw new TransactionError("TRANSACTION_ABORTED_BEFORE_BEGIN", "failed_transaction", {
      rollbackConfirmed: false,
      measurementKnown: db.measurementKnown !== false,
    });
  }
  const tx = await db.transaction();
  let commitStarted = false;
  try {
    const value = await fn(tx);
    if (hooks.isAborted?.()) {
      throw Error("TRANSACTION_ABORTED_BEFORE_COMMIT");
    }
    if (hooks.beforeCommit) {
      await hooks.beforeCommit();
    }
    if (hooks.isAborted?.()) {
      throw Error("TRANSACTION_ABORTED_BEFORE_COMMIT");
    }
    commitStarted = true;
    await tx.commit();
    return {
      status: "confirmed_commit",
      value,
      measurementKnown: db.measurementKnown !== false,
    };
  } catch (error: any) {
    if (commitStarted) {
      const ambiguous =
        db.lastCommitStatus === "ambiguous" || db.measurementKnown === false;
      throw new TransactionError(
        error?.message ?? "COMMIT_FAILED",
        ambiguous ? "ambiguous_commit" : "failed_transaction",
        {
          rollbackConfirmed: false,
          measurementKnown: db.measurementKnown !== false,
          cause: error,
        },
      );
    }
    let rollbackConfirmed = false;
    try {
      await tx.rollback();
      rollbackConfirmed = true;
    } catch {
      rollbackConfirmed = false;
    }
    throw new TransactionError(
      error?.message ?? "TRANSACTION_FAILED",
      rollbackConfirmed ? "confirmed_rollback" : "failed_transaction",
      {
        rollbackConfirmed,
        measurementKnown: db.measurementKnown !== false,
        cause: error,
      },
    );
  }
}

export function guardedWriter(
  raw: any,
  budget: Day1Budget,
  onStatement?: (s: any, r: number, w: number, phase: string) => void,
  hooks: TransactionHooks = {},
) {
  const assertNotAborted = (reason: string) => {
    if (hooks.isAborted?.()) {
      budget.stopped = true;
      throw Error(reason);
    }
  };
  // Serialize budget reserve + dispatch + charge so concurrent callers cannot
  // both pass budget.reserve() simultaneously and oversubscribe the ceiling.
  let budgetTail: Promise<void> = Promise.resolve();
  const serializeBudget = <T>(fn: () => Promise<T>): Promise<T> => {
    const task = budgetTail.then(fn, fn);
    budgetTail = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  };
  const execute = (s: any) =>
    serializeBudget(async () => {
      assertNotAborted("RUN_ABORTED");
      s = typeof s === "string" ? { sql: s } : s;
      const [r, w] = statementEnvelope(s.sql, s.args ?? []);
      budget.reserve(r, w);
      const br = raw.rowsRead,
        bw = raw.rowsWritten;
      let value;
      let succeeded = false;
      try {
        value = await raw.execute(s);
        succeeded = true;
      } finally {
        const rr = raw.rowsRead - br,
          ww = raw.rowsWritten - bw;
        budget.charge(rr, ww);
        if (raw.measurementKnown === false) {
          budget.stopped = true;
          throw Error("UNKNOWN_USAGE_HARD_STOP");
        }
        if (succeeded) onStatement?.(s, rr, ww, budget.phase);
        if (rr > r || ww > w) {
          budget.stopped = true;
          throw Error("STATEMENT_COST_ENVELOPE_BREACH");
        }
      }
      return value;
    });
  const batch = (ss: any[]) =>
    serializeBudget(async () => {
      if (!Array.isArray(ss)) throw Error("INVALID_BATCH_STATEMENTS");
      if (ss.length === 0) return [];
      const normalized = ss.map((s) => (typeof s === "string" ? { sql: s } : s));
      // Validate every statement envelope BEFORE splitting or dispatching any chunk.
      for (const s of normalized) statementEnvelope(s.sql, s.args ?? []);
      const chunks = splitBoundedChunks(normalized);
      const out: any[] = [];
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]!;
        assertNotAborted("RUN_ABORTED_BEFORE_BATCH");
        if (hooks.beforeBatch) {
          await hooks.beforeBatch({
            index: i,
            total: chunks.length,
            statements: chunk.length,
          });
        }
        assertNotAborted("RUN_ABORTED_BEFORE_BATCH");
        let envR = 0,
          envW = 0;
        for (const s of chunk) {
          const [r, w] = statementEnvelope(s.sql, s.args ?? []);
          envR += r;
          envW += w;
        }
        // Conservative per-batch reservation floor (1,200 R / 4,000 W).
        const reserveR = Math.max(BATCH_READ_RESERVATION, envR);
        const reserveW = Math.max(BATCH_WRITE_RESERVATION, envW);
        budget.reserve(reserveR, reserveW);
        const br = raw.rowsRead,
          bw = raw.rowsWritten;
        let results: any[] | undefined;
        let succeeded = false;
        try {
          results = await raw.batch(chunk);
          succeeded = true;
        } finally {
          const rr = raw.rowsRead - br,
            ww = raw.rowsWritten - bw;
          budget.charge(rr, ww);
          if (raw.measurementKnown === false) {
            budget.stopped = true;
            throw Error("UNKNOWN_USAGE_HARD_STOP");
          }
          if (succeeded && results) {
            for (const s of chunk) onStatement?.(s, 0, 0, budget.phase);
          }
          if (rr > reserveR || ww > reserveW) {
            budget.stopped = true;
            throw Error("BATCH_COST_ENVELOPE_BREACH");
          }
        }
        out.push(...(results ?? []));
      }
      return out;
    });
  const db: any = {
    get measurementKnown() {
      return raw.measurementKnown;
    },
    get poisoned() {
      return raw.poisoned ?? raw.writerBlocked ?? false;
    },
    get lastCommitStatus() {
      return raw.lastCommitStatus;
    },
    get lastRollbackStatus() {
      return raw.lastRollbackStatus;
    },
    get recovery() {
      return raw.recovery;
    },
    execute,
    batch,
    transaction: async () => {
      assertNotAborted("RUN_ABORTED_BEFORE_BEGIN");
      await execute("BEGIN IMMEDIATE");
      return {
        execute,
        batch,
        commit: async () => {
          assertNotAborted("RUN_ABORTED_BEFORE_COMMIT");
          if (hooks.beforeCommit) await hooks.beforeCommit();
          assertNotAborted("RUN_ABORTED_BEFORE_COMMIT");
          return execute("COMMIT");
        },
        rollback: async () => {
          const r = raw.rowsRead,
            w = raw.rowsWritten;
          await raw.execute("ROLLBACK");
          const priorPhase = budget.phase;
          const priorStopped = budget.stopped;
          budget.phase = "prep";
          budget.stopped = false;
          try {
            budget.charge(raw.rowsRead - r, raw.rowsWritten - w);
          } catch {
            // Keep confirmed rollback status; budget remains stopped below.
          } finally {
            budget.phase = priorPhase;
            budget.stopped = priorStopped || budget.stopped;
          }
        },
      };
    },
    close: () => raw.close(),
  };
  return db;
}
