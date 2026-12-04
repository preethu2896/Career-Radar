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
export function guardedWriter(
  raw: any,
  budget: Day1Budget,
  onStatement?: (s: any, r: number, w: number, phase: string) => void,
) {
  const execute = async (s: any) => {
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
  };
  const db: any = {
    execute,
    batch: async (ss: any[]) => {
      const out = [];
      for (const s of ss) out.push(await execute(s));
      return out;
    },
    transaction: async () => {
      await execute("BEGIN IMMEDIATE");
      return {
        execute,
        batch: db.batch,
        commit: () => execute("COMMIT"),
        rollback: async () => {
          const r = raw.rowsRead,
            w = raw.rowsWritten;
          await raw.execute("ROLLBACK");
          const prior = budget.phase;
          budget.phase = "prep";
          try {
            budget.charge(raw.rowsRead - r, raw.rowsWritten - w);
          } finally {
            budget.phase = prior;
          }
        },
      };
    },
    close: () => raw.close(),
  };
  return db;
}
