/**
 * Dynamic public eligibility & 72-hour freshness verification for bounded manual runs.
 * Pure, deterministic, zero network access. Never mutates historical records.
 */

export const FRESHNESS_WINDOW_MS = 72 * 60 * 60 * 1000;
export const MAX_ELIGIBLE_PUBLIC_JOBS = 5000;

export type TimestampCheck =
  | { valid: true; ms: number }
  | { valid: false; reason: "missing" | "invalid" | "future" };

export function parseAndValidateTimestamp(
  value: unknown,
  nowMs: number,
  options: { maxFutureSkewMs?: number } = {},
): TimestampCheck {
  if (value == null || value === "") {
    return { valid: false, reason: "missing" };
  }
  if (typeof value !== "string" && !(value instanceof Date)) {
    return { valid: false, reason: "invalid" };
  }
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) {
    return { valid: false, reason: "invalid" };
  }
  const maxSkew = options.maxFutureSkewMs ?? 0;
  if (ms > nowMs + maxSkew) {
    return { valid: false, reason: "future" };
  }
  return { valid: true, ms };
}

export function isFreshWithinWindow(
  checkedAt: unknown,
  nowMs: number,
  windowMs: number = FRESHNESS_WINDOW_MS,
  options: { maxFutureSkewMs?: number } = {},
): boolean {
  const parsed = parseAndValidateTimestamp(checkedAt, nowMs, options);
  if (!parsed.valid) return false;
  return nowMs - parsed.ms <= windowMs;
}

export type ExistingJobRecord = {
  id: string;
  sourceId: string;
  sourceJobId: string;
  status: "OPEN" | "CLOSED" | string;
  missingChecks: number;
  lastCheckedAt: string | null | undefined;
};

export type IncomingBoard = {
  sourceId: string;
  checkedAt: string;
  complete: boolean;
  jobs: Array<{
    id: string;
    sourceJobId: string;
  }>;
};

export type ExpectedEligibilityResult = {
  expectedIds: string[];
  closures: string[];
  firstMisses: string[];
  reopened: string[];
  added: string[];
  expired: string[];
  preservedHistoricalCount: number;
};

export function computeExpectedEligibleSet(input: {
  existingJobs: ExistingJobRecord[];
  incomingBoards: IncomingBoard[];
  approvedSourceIds: readonly string[];
  now: Date | string;
  windowMs?: number;
  maxEligible?: number;
  maxFutureSkewMs?: number;
}): ExpectedEligibilityResult {
  const nowParsed = parseAndValidateTimestamp(
    input.now,
    typeof input.now === "string" ? Date.parse(input.now) : input.now.getTime(),
    { maxFutureSkewMs: Number.MAX_SAFE_INTEGER },
  );
  if (!nowParsed.valid) throw Error("INVALID_CLOCK_TIMESTAMP");
  const nowMs = nowParsed.ms;
  const windowMs = input.windowMs ?? FRESHNESS_WINDOW_MS;
  const maxEligible = input.maxEligible ?? MAX_ELIGIBLE_PUBLIC_JOBS;
  const approved = new Set(input.approvedSourceIds);

  const expected = new Set<string>();
  const closures: string[] = [];
  const firstMisses: string[] = [];
  const reopened: string[] = [];
  const added: string[] = [];
  const expired: string[] = [];

  const boardBySource = new Map<string, IncomingBoard>();
  for (const board of input.incomingBoards) {
    if (!approved.has(board.sourceId)) {
      throw Error("UNAPPROVED_SOURCE");
    }
    if (boardBySource.has(board.sourceId)) {
      throw Error("DUPLICATE_SOURCE_BOARD");
    }
    boardBySource.set(board.sourceId, board);
  }

  // Group existing jobs by sourceId for exact source-ownership handling.
  const existingBySource = new Map<string, ExistingJobRecord[]>();
  const existingById = new Map<string, ExistingJobRecord>();
  for (const job of input.existingJobs) {
    if (existingById.has(job.id)) {
      throw Error("DUPLICATE_EXISTING_JOB_ID");
    }
    existingById.set(job.id, job);
    const list = existingBySource.get(job.sourceId) ?? [];
    list.push(job);
    existingBySource.set(job.sourceId, list);
  }

  // 1. Handle sources refreshed with incoming boards.
  for (const [sourceId, board] of boardBySource.entries()) {
    const sourceExisting = existingBySource.get(sourceId) ?? [];
    if (!board.complete) {
      // Failed or incomplete boards MUST NOT advance miss counters or close jobs.
      for (const old of sourceExisting) {
        if (
          old.status === "OPEN" &&
          isFreshWithinWindow(old.lastCheckedAt, nowMs, windowMs, {
            maxFutureSkewMs: input.maxFutureSkewMs ?? 0,
          })
        ) {
          expected.add(old.id);
        } else if (old.status === "OPEN") {
          expired.push(old.id);
        }
      }
      continue;
    }

    const boardCheck = parseAndValidateTimestamp(board.checkedAt, nowMs, {
      maxFutureSkewMs: input.maxFutureSkewMs ?? 0,
    });
    if (!boardCheck.valid) {
      throw Error("INVALID_BOARD_TIMESTAMP_" + boardCheck.reason.toUpperCase());
    }
    if (board.jobs.length === 0) {
      throw Error("EMPTY_EMPLOYER_BOARD");
    }

    const seenBoardJobIds = new Set<string>();
    const seenBoardSourceJobIds = new Set<string>();
    const oldBySourceJobId = new Map<string, ExistingJobRecord>();
    for (const old of sourceExisting) oldBySourceJobId.set(old.sourceJobId, old);

    const boardFresh = nowMs - boardCheck.ms <= windowMs;
    for (const incoming of board.jobs) {
      if (seenBoardJobIds.has(incoming.id)) {
        throw Error("DUPLICATE_JOB_ID");
      }
      if (seenBoardSourceJobIds.has(incoming.sourceJobId)) {
        throw Error("DUPLICATE_SOURCE_JOB_ID");
      }
      seenBoardJobIds.add(incoming.id);
      seenBoardSourceJobIds.add(incoming.sourceJobId);

      const prior = oldBySourceJobId.get(incoming.sourceJobId);
      if (!prior) {
        added.push(incoming.id);
      } else if (prior.status === "CLOSED") {
        reopened.push(prior.id);
      }
      if (boardFresh) {
        expected.add(prior ? prior.id : incoming.id);
      } else {
        expired.push(prior ? prior.id : incoming.id);
      }
    }

    // Check existing jobs from this source absent from the validated complete board.
    for (const old of sourceExisting) {
      if (old.status !== "OPEN") continue;
      if (seenBoardSourceJobIds.has(old.sourceJobId)) continue;
      const nextMiss = (old.missingChecks ?? 0) + 1;
      if (nextMiss >= 2) {
        closures.push(old.id);
      } else {
        firstMisses.push(old.id);
        if (
          isFreshWithinWindow(old.lastCheckedAt, nowMs, windowMs, {
            maxFutureSkewMs: input.maxFutureSkewMs ?? 0,
          })
        ) {
          expected.add(old.id);
        } else {
          expired.push(old.id);
        }
      }
    }
  }

  // 2. Preserve eligibility rules for existing jobs not belonging to refreshed boards.
  for (const [sourceId, jobs] of existingBySource.entries()) {
    if (boardBySource.has(sourceId)) continue;
    for (const old of jobs) {
      if (old.status !== "OPEN") continue;
      if (
        isFreshWithinWindow(old.lastCheckedAt, nowMs, windowMs, {
          maxFutureSkewMs: input.maxFutureSkewMs ?? 0,
        })
      ) {
        expected.add(old.id);
      } else {
        expired.push(old.id);
      }
    }
  }

  if (expected.size > maxEligible) {
    throw Error("ELIGIBLE_LAUNCH_CAP_EXCEEDED");
  }

  const expectedIds = [...expected].sort();
  return {
    expectedIds,
    closures: closures.sort(),
    firstMisses: firstMisses.sort(),
    reopened: reopened.sort(),
    added: added.sort(),
    expired: expired.sort(),
    preservedHistoricalCount: input.existingJobs.length,
  };
}

export type EligibilityVerificationResult = {
  ok: boolean;
  missingIds: string[];
  unexpectedIds: string[];
  duplicateIds: string[];
  capExceeded: boolean;
};

/**
 * Exact set comparison of expected vs actual public eligible job IDs.
 * Matching counts with differing IDs MUST fail verification.
 */
export function verifyExactEligibilitySet(
  expectedIds: readonly string[],
  actualIds: readonly string[],
  maxEligible: number = MAX_ELIGIBLE_PUBLIC_JOBS,
): EligibilityVerificationResult {
  const expectedSet = new Set(expectedIds);
  const actualSet = new Set<string>();
  const duplicateSet = new Set<string>();

  for (const id of actualIds) {
    if (actualSet.has(id)) duplicateSet.add(id);
    actualSet.add(id);
  }

  const missingIds = [...expectedSet].filter((id) => !actualSet.has(id)).sort();
  const unexpectedIds = [...actualSet]
    .filter((id) => !expectedSet.has(id))
    .sort();
  const duplicateIds = [...duplicateSet].sort();
  const capExceeded = actualSet.size > maxEligible;

  return {
    ok:
      missingIds.length === 0 &&
      unexpectedIds.length === 0 &&
      duplicateIds.length === 0 &&
      !capExceeded,
    missingIds,
    unexpectedIds,
    duplicateIds,
    capExceeded,
  };
}

export function assertFreshnessWindow(
  jobs: ReadonlyArray<{ id: string; lastCheckedAt: string | null | undefined }>,
  now: Date | string,
  windowMs: number = FRESHNESS_WINDOW_MS,
  options: { maxFutureSkewMs?: number } = {},
): { staleIds: string[]; invalidIds: string[] } {
  const nowMs = typeof now === "string" ? Date.parse(now) : now.getTime();
  if (!Number.isFinite(nowMs)) throw Error("INVALID_CLOCK_TIMESTAMP");
  const staleIds: string[] = [];
  const invalidIds: string[] = [];
  for (const j of jobs) {
    const parsed = parseAndValidateTimestamp(j.lastCheckedAt, nowMs, options);
    if (!parsed.valid) {
      invalidIds.push(j.id);
    } else if (nowMs - parsed.ms > windowMs) {
      staleIds.push(j.id);
    }
  }
  return { staleIds: staleIds.sort(), invalidIds: invalidIds.sort() };
}
