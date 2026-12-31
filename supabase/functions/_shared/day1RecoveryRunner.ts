/**
 * Phase R6A — Controlled Day 1 Recovery Runner Orchestrator.
 *
 * Wires `executeAtomicRecoveryTransition`, `runBoundedRecoveryPreflight`,
 * `validateRecoveryApproval`, `validateRecoveryBudget`, and
 * `validateRecoveryUsageEvidence` into a deterministic, dependency-injected
 * lifecycle with zero implicit retries and fail-closed defaults.
 *
 * Does NOT authorize or execute live recovery by itself.
 * All defaults keep kill_switch=1, schedules OFF, day2Approved=false.
 */

import {
  EXPECTED_PRIOR_RUN_ID,
  RECOVERY_CLI_FLAG,
  executeAtomicRecoveryTransition,
  runBoundedRecoveryPreflight,
  validateRecoveryApproval,
  validateRecoveryBudget,
  type ApprovedSource,
  type BillingBaselineConfig,
  type RecoveryApprovalConfig,
  type RecoveryBudgetConfig,
  type SqlExecutor,
  type UsageEvidenceSnapshot,
} from "./day1RecoveryControl.ts";

export type RecoveryCommitOutcome =
  | { status: "confirmed" }
  | { status: "ambiguous"; error?: string }
  | { status: "failed"; error: string };

export type RecoveryRollbackOutcome =
  | { status: "confirmed" }
  | { status: "unconfirmed"; error?: string };

export type RecoveryPublishOutcome =
  | { status: "published"; generation: string }
  | { status: "ambiguous_promotion"; error: string }
  | { status: "failed"; error: string };

export type RecoveryRunResult = {
  status:
    | "completed_awaiting_confirmation"
    | "committed_incomplete"
    | "ambiguous_commit"
    | "aborted";
  archived: boolean;
  archiveVerified: boolean;
  committed: boolean;
  published: boolean;
  rolledBack: boolean;
  rollbackStatus: "confirmed" | "unconfirmed" | "not_attempted";
  needsManualVerification: boolean;
  retried: false;
  killSwitch: true;
  scheduleInstalled: false;
  day2Approved: false;
  usageMeasurement: "complete" | "partial" | "unknown";
  recordedReads: number | null;
  recordedWrites: number | null;
  recoveryRunId: string | null;
  authorizationId: string | null;
  generation: string | null;
  errors: string[];
};

export type RecoveryRunnerDeps = {
  argv: readonly string[];
  approval: RecoveryApprovalConfig;
  budget: RecoveryBudgetConfig;
  db: SqlExecutor;
  expectedMonth: string;
  historicalEvidenceMonth?: string;
  billingBaseline?: BillingBaselineConfig;
  now?: () => string;
  isAborted?: () => boolean;
  /** Performs bounded read-only preflight inspection (<= 2,000 reads, 0 writes). */
  inspectPreflight: () => Promise<{
    rowsRead: number;
    rowsWritten: number;
    measurementKnown: boolean;
    priorControl: { run_id: string; status: string; kill_switch: number } | null;
    sources: ApprovedSource[];
    usageEvidence: UsageEvidenceSnapshot;
    currentUsageEvidence?: UsageEvidenceSnapshot;
  }>;
  /** Runs the bounded incremental import transaction inside a caller-supplied boundary. */
  executeRecoveryTransaction: () => Promise<{
    commit: RecoveryCommitOutcome;
    rowsRead: number | null;
    rowsWritten: number | null;
    measurementKnown: boolean;
  }>;
  /** Attempts rollback ONLY for pre-commit failures. */
  rollbackTransaction?: () => Promise<RecoveryRollbackOutcome>;
  /** Post-commit compare-and-set fallback/backup publication (never retried blindly). */
  publishAfterCommit?: (recoveryRunId: string) => Promise<RecoveryPublishOutcome>;
  /** Persists final usage ledger event without treating unknown usage as zero. */
  recordFinalUsage?: (event: {
    requestId: string;
    rowsRead: number | null;
    measurement: "complete" | "partial" | "unknown";
  }) => Promise<void>;
  /** Records final control state without disabling kill_switch. */
  recordControlState?: (state: {
    runId: string;
    status: string;
    logJson: string;
  }) => Promise<void>;
};

function sanitizeCode(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /^[A-Z0-9_]{3,80}$/.test(msg) ? msg : fallback;
}

function classifyUsage(
  measurementKnown: boolean,
  rowsRead: number | null,
): "complete" | "partial" | "unknown" {
  if (rowsRead === null || !Number.isSafeInteger(rowsRead) || rowsRead < 0) {
    return "unknown";
  }
  return measurementKnown ? "complete" : "partial";
}

function baseResult(approval?: RecoveryApprovalConfig): RecoveryRunResult {
  return {
    status: "aborted",
    archived: false,
    archiveVerified: false,
    committed: false,
    published: false,
    rolledBack: false,
    rollbackStatus: "not_attempted",
    needsManualVerification: false,
    retried: false,
    killSwitch: true,
    scheduleInstalled: false,
    day2Approved: false,
    usageMeasurement: "unknown",
    recordedReads: null,
    recordedWrites: null,
    recoveryRunId: approval?.recoveryRunId || null,
    authorizationId: approval?.authorizationId || null,
    generation: null,
    errors: [],
  };
}

function verifyArchiveRow(
  db: SqlExecutor,
  approval: RecoveryApprovalConfig,
): boolean {
  const row = db
    .prepare(
      `SELECT authorization_id, recovery_run_id, prior_run_id, prior_kill_switch, prior_status
         FROM catalogue_day1_control_archive
        WHERE authorization_id = ? AND recovery_run_id = ? AND prior_run_id = ?`,
    )
    .get(approval.authorizationId, approval.recoveryRunId, EXPECTED_PRIOR_RUN_ID);
  if (!row) return false;
  return (
    row.authorization_id === approval.authorizationId &&
    row.recovery_run_id === approval.recoveryRunId &&
    row.prior_run_id === EXPECTED_PRIOR_RUN_ID &&
    row.prior_kill_switch === 1 &&
    row.prior_status === "aborted"
  );
}

/**
 * Executes the controlled recovery flow fail-closed:
 * 1. Explicit CLI flag + enabled approval + validated budget.
 * 2. Safe abort check.
 * 3. Bounded read-only preflight (<= 2,000 reads, 0 writes) + usage evidence check.
 * 4. Atomic BEGIN IMMEDIATE CAS transition archiving prior aborted control row (kill_switch stays 1).
 * 5. Archive read-back verification.
 * 6. Pre-execution abort check.
 * 7. Recovery transaction execution with explicit confirmed/ambiguous/failed handling (NO retries).
 * 8. Post-commit compare-and-set publication (failure -> committed_incomplete, NEVER rolled back).
 * 9. Truthful usage recording (complete / partial / unknown — never coercing unknown to zero).
 */
export async function runDay1RecoveryFlow(
  deps: RecoveryRunnerDeps,
): Promise<RecoveryRunResult> {
  const result = baseResult(deps.approval);
  const nowIso = deps.now ?? (() => new Date().toISOString());

  try {
    // 1. Explicit CLI authorization gate.
    if (!deps.argv.includes(RECOVERY_CLI_FLAG)) {
      throw Error("EXPLICIT_RECOVERY_FLAG_REQUIRED");
    }
    validateRecoveryBudget(deps.budget);
    validateRecoveryApproval(deps.approval, deps.budget, { requireEnabled: true });

    if (deps.isAborted?.()) {
      throw Error("RECOVERY_ABORTED_BEFORE_PREFLIGHT");
    }

    // 2. Bounded read-only preflight + usage evidence validation.
    const preflight = await deps.inspectPreflight();
    runBoundedRecoveryPreflight({
      ...preflight,
      expectedMonth: deps.expectedMonth,
      ...(deps.historicalEvidenceMonth !== undefined
        ? { historicalEvidenceMonth: deps.historicalEvidenceMonth }
        : {}),
      ...(deps.billingBaseline !== undefined
        ? { billingBaseline: deps.billingBaseline }
        : {}),
    });
    result.recordedReads = preflight.rowsRead;
    result.recordedWrites = preflight.rowsWritten;
    result.usageMeasurement = "complete";

    if (deps.isAborted?.()) {
      throw Error("RECOVERY_ABORTED_BEFORE_TRANSITION");
    }

    // 3. Atomic CAS transition archiving prior aborted row while keeping kill_switch=1.
    const transition = executeAtomicRecoveryTransition(deps.db, {
      approval: deps.approval,
      budget: deps.budget,
      transitionedAt: nowIso(),
    });
    result.archived = transition.archived;
    result.recoveryRunId = transition.recoveryRunId;
    result.authorizationId = transition.authorizationId;

    // 4. Verify append-only archive record read-back.
    if (!verifyArchiveRow(deps.db, deps.approval)) {
      throw Error("RECOVERY_ARCHIVE_VERIFICATION_FAILED");
    }
    result.archiveVerified = true;

    if (deps.isAborted?.()) {
      throw Error("RECOVERY_ABORTED_AFTER_TRANSITION");
    }

    // 5. Execute recovery transaction (NO automatic retries).
    const tx = await deps.executeRecoveryTransaction();
    const txReads =
      tx.rowsRead !== null && Number.isSafeInteger(tx.rowsRead) && tx.rowsRead >= 0
        ? preflight.rowsRead + tx.rowsRead
        : null;
    const txWrites =
      tx.rowsWritten !== null && Number.isSafeInteger(tx.rowsWritten) && tx.rowsWritten >= 0
        ? preflight.rowsWritten + tx.rowsWritten
        : null;
    result.recordedReads = txReads;
    result.recordedWrites = txWrites;
    result.usageMeasurement = classifyUsage(tx.measurementKnown, txReads);

    if (tx.commit.status === "ambiguous") {
      // Unavoidable commit ambiguity window: NEVER retry, NEVER claim rollback.
      result.status = "ambiguous_commit";
      result.committed = false;
      result.needsManualVerification = true;
      result.errors.push(sanitizeCode(tx.commit.error, "AMBIGUOUS_COMMIT_OUTCOME"));
      if (deps.recordFinalUsage) {
        await deps.recordFinalUsage({
          requestId: `${deps.approval.recoveryRunId}-database`,
          rowsRead: txReads,
          measurement: txReads === null ? "unknown" : "partial",
        });
      }
      if (deps.recordControlState) {
        await deps.recordControlState({
          runId: deps.approval.recoveryRunId,
          status: "ambiguous_commit",
          logJson: JSON.stringify(result),
        });
      }
      return result;
    }

    if (tx.commit.status === "failed") {
      result.errors.push(sanitizeCode(tx.commit.error, "RECOVERY_TRANSACTION_FAILED"));
      if (deps.rollbackTransaction) {
        try {
          const rb = await deps.rollbackTransaction();
          if (rb.status === "confirmed") {
            result.rolledBack = true;
            result.rollbackStatus = "confirmed";
          } else {
            result.rollbackStatus = "unconfirmed";
            result.needsManualVerification = true;
          }
        } catch {
          result.rollbackStatus = "unconfirmed";
          result.needsManualVerification = true;
        }
      } else {
        result.needsManualVerification = true;
      }
      if (deps.recordFinalUsage) {
        await deps.recordFinalUsage({
          requestId: `${deps.approval.recoveryRunId}-database`,
          rowsRead: txReads,
          measurement: result.usageMeasurement,
        });
      }
      if (deps.recordControlState) {
        await deps.recordControlState({
          runId: deps.approval.recoveryRunId,
          status: "aborted",
          logJson: JSON.stringify(result),
        });
      }
      return result;
    }

    // 6. Confirmed database commit — post-commit failures are committed_incomplete.
    result.committed = true;

    if (deps.publishAfterCommit) {
      let pub: RecoveryPublishOutcome;
      try {
        pub = await deps.publishAfterCommit(deps.approval.recoveryRunId);
      } catch (err) {
        pub = { status: "failed", error: sanitizeCode(err, "POST_COMMIT_PUBLISH_FAILED") };
      }
      if (pub.status === "published") {
        result.published = true;
        result.generation = pub.generation;
      } else if (pub.status === "ambiguous_promotion") {
        result.status = "committed_incomplete";
        result.needsManualVerification = true;
        result.errors.push(sanitizeCode(pub.error, "AMBIGUOUS_PROMOTION"));
      } else {
        result.status = "committed_incomplete";
        result.needsManualVerification = true;
        result.errors.push(sanitizeCode(pub.error, "POST_COMMIT_PUBLISH_FAILED"));
      }
    }

    if (result.status !== "committed_incomplete") {
      if (result.usageMeasurement !== "complete") {
        result.status = "committed_incomplete";
        result.needsManualVerification = true;
        result.errors.push("INCOMPLETE_RECOVERY_USAGE");
      } else {
        result.status = "completed_awaiting_confirmation";
      }
    }

    if (deps.recordFinalUsage) {
      await deps.recordFinalUsage({
        requestId: `${deps.approval.recoveryRunId}-database`,
        rowsRead: txReads,
        measurement: result.usageMeasurement,
      });
    }
    if (deps.recordControlState) {
      await deps.recordControlState({
        runId: deps.approval.recoveryRunId,
        status: result.status,
        logJson: JSON.stringify(result),
      });
    }
    return result;
  } catch (err) {
    if (result.status !== "ambiguous_commit") {
      result.status = result.committed ? "committed_incomplete" : "aborted";
    }
    result.errors.push(sanitizeCode(err, "RECOVERY_FAILED"));
    if (result.archiveVerified && !result.committed) {
      result.needsManualVerification = true;
    }
    return result;
  }
}
