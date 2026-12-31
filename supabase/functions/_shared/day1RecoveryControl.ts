/**
 * DBOPT-13 (Reconstructed Phase R3F, 2026-12-28)
 * Disabled-by-default recovery authorization, append-only control archive,
 * atomic BEGIN IMMEDIATE compare-and-swap transition, bounded read-only preflight,
 * and usage evidence validation.
 *
 * Does NOT authorize or execute live recovery.
 */

import { DAY1 } from "./catalogueRunBudget.ts";

export const EXPECTED_PRIOR_RUN_ID = "day1-2026-12-04T09-38-58-963Z";
export const HISTORICAL_EVIDENCE_MONTH = "2026-12";
export const HISTORICAL_PARTIAL_REQUEST_ID =
  "day1-2026-12-04T09-38-58-963Z-database";
export const HISTORICAL_PARTIAL_READS = 3683;
export const HISTORICAL_DAY1_LOWER_BOUND_READS = 4694;
export const MONTHLY_PLANNING_READ_CEILING = 125_000_000;
export const RECOVERY_PREFLIGHT_READ_CEILING = 2000;
export const RECOVERY_PREFLIGHT_WRITE_CEILING = 0;
export const RECOVERY_CLI_FLAG = "--execute-approved-day1-recovery";

export const RECOVERY_ARCHIVE_SCHEMA_SQL = [
  `CREATE TABLE IF NOT EXISTS catalogue_day1_control_archive(
    archive_id INTEGER PRIMARY KEY AUTOINCREMENT,
    authorization_id TEXT NOT NULL UNIQUE,
    recovery_run_id TEXT NOT NULL UNIQUE,
    prior_run_id TEXT NOT NULL UNIQUE,
    prior_kill_switch INTEGER NOT NULL CHECK(prior_kill_switch = 1),
    prior_status TEXT NOT NULL CHECK(prior_status = 'aborted'),
    prior_allowed_ids TEXT NOT NULL,
    prior_log_json TEXT NOT NULL,
    approval_json TEXT NOT NULL,
    transitioned_at TEXT NOT NULL
  )`,
  `CREATE TRIGGER IF NOT EXISTS catalogue_day1_control_archive_no_update
   BEFORE UPDATE ON catalogue_day1_control_archive
   BEGIN SELECT RAISE(ABORT, 'CONTROL_ARCHIVE_APPEND_ONLY'); END`,
  `CREATE TRIGGER IF NOT EXISTS catalogue_day1_control_archive_no_delete
   BEFORE DELETE ON catalogue_day1_control_archive
   BEGIN SELECT RAISE(ABORT, 'CONTROL_ARCHIVE_APPEND_ONLY'); END`,
];

export type ApprovedSource = {
  id: string;
  name: string;
  provider: string;
};

export type RecoveryApprovalConfig = {
  schema: string;
  status?: string;
  authorizationEnabled: boolean;
  manualOnly: boolean;
  scheduleApproved: boolean;
  day2Approved: boolean;
  authorizationId: string;
  recoveryRunId: string;
  expectedPriorRunId: string;
  expectedPriorStatus: string;
  expectedPriorKillSwitch: number;
  budgetConfigPath: string;
  approvedSources: ApprovedSource[];
};

export type RecoveryBudgetConfig = {
  schema: string;
  authorizationEnabled: boolean;
  scheduleApproved: boolean;
  day2Approved: boolean;
  sources: Record<string, { name: string; provider: string; reads: number; writes: number }>;
  shared: {
    reads: number;
    writes: number;
    ordinaryAvailableReads: number;
    ordinaryAvailableWrites: number;
    emergencyReserveReads: number;
    emergencyReserveWrites: number;
  };
  runnerSubtotal: { reads: number; writes: number };
  preflightReadOnly: { reads: number; writes: number };
  overallProposedCeiling: { reads: number; writes: number };
};

export function parseRecoveryCliArgs(argv: readonly string[]): {
  isRecoveryExecution: boolean;
  isOrdinaryDay1Execution: boolean;
} {
  const isRecoveryExecution = argv.includes(RECOVERY_CLI_FLAG);
  const isOrdinaryDay1Execution = argv.includes("--execute-approved-day1");
  return { isRecoveryExecution, isOrdinaryDay1Execution };
}

export function validateApprovedSources(sources: readonly ApprovedSource[]): void {
  if (!Array.isArray(sources) || sources.length !== DAY1.length) {
    throw Error("INVALID_APPROVED_SOURCE_COUNT");
  }
  const seen = new Set<string>();
  for (let i = 0; i < DAY1.length; i++) {
    const expected = DAY1[i]!;
    const actual = sources[i];
    if (!actual || typeof actual.id !== "string") {
      throw Error("INVALID_APPROVED_SOURCE_ENTRY");
    }
    if (seen.has(actual.id)) {
      throw Error("DUPLICATE_APPROVED_SOURCE");
    }
    seen.add(actual.id);
    if (
      actual.id !== expected.id ||
      actual.name !== expected.name ||
      actual.provider !== expected.provider
    ) {
      throw Error("APPROVED_SOURCE_MISMATCH");
    }
  }
}

export function validateRecoveryBudget(budget: RecoveryBudgetConfig): void {
  if (!budget || budget.schema !== "day1-recovery-budget-v1") {
    throw Error("INVALID_RECOVERY_BUDGET_SCHEMA");
  }
  if (budget.scheduleApproved !== false || budget.day2Approved !== false) {
    throw Error("UNAPPROVED_SCHEDULE_OR_DAY2");
  }
  let srcR = 0;
  let srcW = 0;
  for (const s of DAY1) {
    const entry = budget.sources?.[s.id];
    if (
      !entry ||
      entry.name !== s.name ||
      entry.provider !== s.provider ||
      !Number.isSafeInteger(entry.reads) ||
      !Number.isSafeInteger(entry.writes) ||
      entry.reads <= 0 ||
      entry.writes <= 0
    ) {
      throw Error("INVALID_RECOVERY_SOURCE_BUDGET");
    }
    srcR += entry.reads;
    srcW += entry.writes;
  }
  if (Object.keys(budget.sources).length !== DAY1.length) {
    throw Error("UNEXPECTED_RECOVERY_BUDGET_SOURCE");
  }
  const { shared, runnerSubtotal, preflightReadOnly, overallProposedCeiling } = budget;
  if (
    shared.ordinaryAvailableReads + shared.emergencyReserveReads !== shared.reads ||
    shared.ordinaryAvailableWrites + shared.emergencyReserveWrites !== shared.writes ||
    shared.emergencyReserveReads !== 30 ||
    shared.emergencyReserveWrites !== 40
  ) {
    throw Error("INVALID_EMERGENCY_RESERVE_SPLIT");
  }
  if (srcR + shared.reads !== runnerSubtotal.reads || srcW + shared.writes !== runnerSubtotal.writes) {
    throw Error("RUNNER_SUBTOTAL_MISMATCH");
  }
  if (preflightReadOnly.writes !== 0 || preflightReadOnly.reads !== RECOVERY_PREFLIGHT_READ_CEILING) {
    throw Error("INVALID_PREFLIGHT_CEILING");
  }
  if (
    runnerSubtotal.reads + preflightReadOnly.reads !== overallProposedCeiling.reads ||
    runnerSubtotal.writes !== overallProposedCeiling.writes
  ) {
    throw Error("OVERALL_RECOVERY_CEILING_MISMATCH");
  }
}

export function validateRecoveryApproval(
  approval: RecoveryApprovalConfig,
  budget: RecoveryBudgetConfig,
  options: { requireEnabled?: boolean } = {},
): void {
  if (!approval || approval.schema !== "day1-recovery-approval-v1") {
    throw Error("INVALID_RECOVERY_APPROVAL_SCHEMA");
  }
  if (approval.manualOnly !== true) throw Error("RECOVERY_MUST_BE_MANUAL_ONLY");
  if (approval.scheduleApproved !== false) throw Error("RECOVERY_SCHEDULE_FORBIDDEN");
  if (approval.day2Approved !== false) throw Error("RECOVERY_DAY2_FORBIDDEN");
  if (approval.expectedPriorRunId !== EXPECTED_PRIOR_RUN_ID) {
    throw Error("WRONG_EXPECTED_PRIOR_RUN_ID");
  }
  if (approval.expectedPriorStatus !== "aborted") {
    throw Error("WRONG_EXPECTED_PRIOR_STATUS");
  }
  if (approval.expectedPriorKillSwitch !== 1) {
    throw Error("KILL_SWITCH_MUST_BE_ENABLED");
  }
  if (approval.budgetConfigPath !== "catalogue/day1-recovery-budget.json") {
    throw Error("INVALID_BUDGET_CONFIG_PATH");
  }
  validateApprovedSources(approval.approvedSources);
  validateRecoveryBudget(budget);

  if (options.requireEnabled) {
    if (approval.authorizationEnabled !== true) {
      throw Error("RECOVERY_AUTHORIZATION_DISABLED");
    }
    if (
      typeof approval.authorizationId !== "string" ||
      approval.authorizationId.trim().length < 8
    ) {
      throw Error("MISSING_AUTHORIZATION_ID");
    }
    if (
      typeof approval.recoveryRunId !== "string" ||
      approval.recoveryRunId.trim().length < 8 ||
      approval.recoveryRunId === approval.expectedPriorRunId
    ) {
      throw Error("INVALID_RECOVERY_RUN_ID");
    }
  } else if (approval.authorizationEnabled !== false) {
    throw Error("RECOVERY_MUST_DEFAULT_DISABLED");
  }
}

export type SqlExecutor = {
  exec: (sql: string) => void;
  prepare: (sql: string) => {
    get: (...args: any[]) => any;
    all: (...args: any[]) => any[];
    run: (...args: any[]) => { changes: number | bigint };
  };
};

/**
 * Atomic BEGIN IMMEDIATE compare-and-swap recovery control transition.
 * Archives prior aborted control row into append-only archive table, then
 * updates catalogue_day1_control keeping kill_switch=1 in 'recovery_prepared'.
 * Rolls back cleanly if any check or uniqueness constraint fails.
 */
export function executeAtomicRecoveryTransition(
  db: SqlExecutor,
  params: {
    approval: RecoveryApprovalConfig;
    budget: RecoveryBudgetConfig;
    transitionedAt?: string;
  },
): { archived: true; recoveryRunId: string; authorizationId: string } {
  validateRecoveryApproval(params.approval, params.budget, { requireEnabled: true });
  const transitionedAt = params.transitionedAt ?? new Date().toISOString();
  const { authorizationId, recoveryRunId, expectedPriorRunId } = params.approval;

  for (const ddl of RECOVERY_ARCHIVE_SCHEMA_SQL) {
    db.exec(ddl);
  }

  db.exec("BEGIN IMMEDIATE");
  try {
    const prior = db
      .prepare("SELECT id,kill_switch,run_id,allowed_ids,status,log_json FROM catalogue_day1_control WHERE id=1")
      .get();
    if (!prior) throw Error("MISSING_PRIOR_CONTROL_RECORD");
    if (prior.run_id !== expectedPriorRunId) throw Error("PRIOR_RUN_ID_MISMATCH");
    if (prior.status !== "aborted") throw Error("PRIOR_STATUS_NOT_ABORTED");
    if (prior.kill_switch !== 1) throw Error("PRIOR_KILL_SWITCH_NOT_ENABLED");

    const inserted = db
      .prepare(
        `INSERT INTO catalogue_day1_control_archive(
          authorization_id, recovery_run_id, prior_run_id, prior_kill_switch,
          prior_status, prior_allowed_ids, prior_log_json, approval_json, transitioned_at
        )
        SELECT ?, ?, run_id, kill_switch, status, allowed_ids, log_json, ?, ?
        FROM catalogue_day1_control
        WHERE id=1 AND run_id=? AND status='aborted' AND kill_switch=1
        RETURNING authorization_id`,
      )
      .get(
        authorizationId,
        recoveryRunId,
        JSON.stringify(params.approval),
        transitionedAt,
        expectedPriorRunId,
      );
    if (!inserted) throw Error("CONTROL_ARCHIVE_INSERT_FAILED");

    const updated = db
      .prepare(
        `UPDATE catalogue_day1_control
         SET kill_switch=1, status='recovery_prepared', run_id=?
         WHERE id=1 AND run_id=? AND status='aborted' AND kill_switch=1
         RETURNING run_id`,
      )
      .get(recoveryRunId, expectedPriorRunId);
    if (!updated) throw Error("CONTROL_CAS_UPDATE_FAILED");

    db.exec("COMMIT");
    return { archived: true, recoveryRunId, authorizationId };
  } catch (error) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Preserve primary transition error if rollback also fails.
    }
    throw error;
  }
}

export type UsageEvidenceSnapshot = {
  month: string;
  rowsRead: number;
  cap: number;
  incomplete: boolean;
  partialEventCount: number;
  partialEvents: Array<{
    requestId: string;
    action: string;
    rowsRead: number;
    at: string;
  }>;
  truncated: boolean;
};

export function validateRecoveryUsageEvidence(
  evidence: UsageEvidenceSnapshot,
  expectedMonth: string,
  options: { requireHistoricalPartial?: boolean } = {},
): { ok: true; totalRecordedReads: number } {
  if (!evidence || typeof evidence !== "object") {
    throw Error("MISSING_USAGE_EVIDENCE");
  }
  if (evidence.month !== expectedMonth) throw Error("USAGE_EVIDENCE_MONTH_MISMATCH");
  if (
    !Number.isSafeInteger(evidence.rowsRead) ||
    evidence.rowsRead < 0 ||
    !Number.isSafeInteger(evidence.cap) ||
    evidence.cap <= 0 ||
    !Number.isSafeInteger(evidence.partialEventCount) ||
    evidence.partialEventCount < 0
  ) {
    throw Error("INVALID_USAGE_EVIDENCE_COUNTERS");
  }
  if (evidence.rowsRead >= MONTHLY_PLANNING_READ_CEILING) {
    throw Error("MONTHLY_PLANNING_CEILING_EXCEEDED");
  }
  if (evidence.truncated) throw Error("USAGE_EVIDENCE_TRUNCATED");
  if (!Array.isArray(evidence.partialEvents)) {
    throw Error("INVALID_PARTIAL_EVENTS_LIST");
  }
  if (evidence.partialEvents.length !== evidence.partialEventCount) {
    throw Error("PARTIAL_EVENT_COUNT_MISMATCH");
  }

  const seen = new Set<string>();
  let foundHistorical = false;
  let partialReadsSum = 0;
  for (const ev of evidence.partialEvents) {
    if (!ev || typeof ev.requestId !== "string" || !Number.isSafeInteger(ev.rowsRead) || ev.rowsRead < 0) {
      throw Error("INVALID_PARTIAL_EVENT");
    }
    if (seen.has(ev.requestId)) throw Error("DUPLICATE_USAGE_EVIDENCE_ID");
    seen.add(ev.requestId);
    partialReadsSum += ev.rowsRead;
    if (ev.requestId === HISTORICAL_PARTIAL_REQUEST_ID) {
      if (ev.rowsRead !== HISTORICAL_PARTIAL_READS) {
        throw Error("HISTORICAL_PARTIAL_READS_MISMATCH");
      }
      foundHistorical = true;
    } else {
      throw Error("UNEXPECTED_PARTIAL_USAGE_EVENT");
    }
  }
  if (partialReadsSum > evidence.rowsRead) {
    throw Error("USAGE_EVIDENCE_TOTAL_INCONSISTENT");
  }
  if (options.requireHistoricalPartial !== false) {
    if (!evidence.incomplete) throw Error("HISTORICAL_INCOMPLETE_FLAG_REQUIRED");
    if (!foundHistorical) throw Error("MISSING_HISTORICAL_PARTIAL_EVENT");
  }
  return { ok: true, totalRecordedReads: evidence.rowsRead };
}

export type BillingBaselineConfig = {
  baselineMonth: string;
  baselineReads: number;
  quotaResetConfirmed: boolean;
  dashboardObservedAt?: string;
};

/**
 * Validates billing baseline configuration WITHOUT assuming that a monthly
 * Turso quota reset has occurred. Fails closed unless explicitly confirmed.
 */
export function validateBillingBaseline(
  config: BillingBaselineConfig,
  expectedBillingMonth: string,
): { ok: true; billingMonth: string; baselineReads: number } {
  if (!config || typeof config !== "object") {
    throw Error("MISSING_BILLING_BASELINE");
  }
  if (!/^\d{4}-\d{2}$/.test(expectedBillingMonth)) {
    throw Error("INVALID_EXPECTED_BILLING_MONTH");
  }
  if (config.baselineMonth !== expectedBillingMonth) {
    throw Error("BILLING_BASELINE_MONTH_MISMATCH");
  }
  if (!Number.isSafeInteger(config.baselineReads) || config.baselineReads < 0) {
    throw Error("INVALID_BILLING_BASELINE_READS");
  }
  if (config.baselineReads >= MONTHLY_PLANNING_READ_CEILING) {
    throw Error("MONTHLY_PLANNING_CEILING_EXCEEDED");
  }
  if (config.quotaResetConfirmed !== true) {
    throw Error("QUOTA_RESET_NOT_CONFIRMED");
  }
  if (expectedBillingMonth > HISTORICAL_EVIDENCE_MONTH) {
    if (
      typeof config.dashboardObservedAt !== "string" ||
      !Number.isFinite(Date.parse(config.dashboardObservedAt))
    ) {
      throw Error("QUOTA_RESET_OBSERVATION_TIMESTAMP_REQUIRED");
    }
    const observedMonth = config.dashboardObservedAt.slice(0, 7);
    if (observedMonth < expectedBillingMonth) {
      throw Error("QUOTA_RESET_OBSERVATION_BEFORE_BILLING_MONTH");
    }
  }
  return {
    ok: true,
    billingMonth: config.baselineMonth,
    baselineReads: config.baselineReads,
  };
}

/**
 * Cross-month Option C2 usage evidence validator:
 * - Always validates historical Dec 4 partial evidence inside `historicalEvidenceMonth` (2026-12).
 * - When `currentBillingMonth` differs (e.g. 2027-01), validates the active month separately
 *   WITHOUT wrongly requiring the Dec 4 partial event to exist in January.
 */
export function validateCrossMonthRecoveryEvidence(input: {
  historicalEvidence: UsageEvidenceSnapshot;
  historicalEvidenceMonth?: string;
  currentUsageEvidence?: UsageEvidenceSnapshot;
  currentBillingMonth: string;
}): { ok: true; historicalReads: number; currentMonthReads: number } {
  const histMonth = input.historicalEvidenceMonth ?? HISTORICAL_EVIDENCE_MONTH;
  const hist = validateRecoveryUsageEvidence(input.historicalEvidence, histMonth, {
    requireHistoricalPartial: true,
  });
  if (input.currentBillingMonth === histMonth) {
    return {
      ok: true,
      historicalReads: hist.totalRecordedReads,
      currentMonthReads: hist.totalRecordedReads,
    };
  }
  if (!input.currentUsageEvidence) {
    throw Error("MISSING_CURRENT_MONTH_USAGE_EVIDENCE");
  }
  const current = validateRecoveryUsageEvidence(
    input.currentUsageEvidence,
    input.currentBillingMonth,
    { requireHistoricalPartial: false },
  );
  return {
    ok: true,
    historicalReads: hist.totalRecordedReads,
    currentMonthReads: current.totalRecordedReads,
  };
}

export function runBoundedRecoveryPreflight(input: {
  rowsRead: number;
  rowsWritten: number;
  measurementKnown: boolean;
  priorControl: { run_id: string; status: string; kill_switch: number } | null;
  sources: ApprovedSource[];
  usageEvidence: UsageEvidenceSnapshot;
  expectedMonth: string;
  historicalEvidenceMonth?: string;
  currentUsageEvidence?: UsageEvidenceSnapshot;
  billingBaseline?: BillingBaselineConfig;
}): { passed: true; preflightReads: number } {
  if (!input.measurementKnown) throw Error("PREFLIGHT_USAGE_UNKNOWN");
  if (!Number.isSafeInteger(input.rowsRead) || input.rowsRead < 0) {
    throw Error("INVALID_PREFLIGHT_READS");
  }
  if (input.rowsWritten !== 0) throw Error("PREFLIGHT_WRITES_FORBIDDEN");
  if (input.rowsRead >= RECOVERY_PREFLIGHT_READ_CEILING) {
    throw Error("PREFLIGHT_READ_CEILING_EXCEEDED");
  }
  validateApprovedSources(input.sources);
  if (!input.priorControl) throw Error("MISSING_PRIOR_CONTROL_RECORD");
  if (input.priorControl.run_id !== EXPECTED_PRIOR_RUN_ID) {
    throw Error("PRIOR_RUN_ID_MISMATCH");
  }
  if (input.priorControl.status !== "aborted" || input.priorControl.kill_switch !== 1) {
    throw Error("INVALID_PRIOR_CONTROL_STATE");
  }
  if (input.billingBaseline) {
    validateBillingBaseline(input.billingBaseline, input.expectedMonth);
  }
  if (input.historicalEvidenceMonth && input.historicalEvidenceMonth !== input.expectedMonth) {
    validateCrossMonthRecoveryEvidence({
      historicalEvidence: input.usageEvidence,
      historicalEvidenceMonth: input.historicalEvidenceMonth,
      ...(input.currentUsageEvidence !== undefined
        ? { currentUsageEvidence: input.currentUsageEvidence }
        : {}),
      currentBillingMonth: input.expectedMonth,
    });
  } else {
    validateRecoveryUsageEvidence(input.usageEvidence, input.expectedMonth);
  }
  return { passed: true, preflightReads: input.rowsRead };
}
