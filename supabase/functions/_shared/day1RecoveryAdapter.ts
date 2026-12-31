/**
 * Phase R6B-LOCAL — Portable Turso / R2 / Supabase Recovery Adapter.
 *
 * Implements the dependency-injected adapter consumed by `runDay1RecoveryFlow()`
 * using mocked transports or isolated local databases ONLY during local testing.
 *
 * STRICT SAFETY BOUNDARIES:
 * - Strictly OUTSIDE the production Cloudflare Worker bundle (`server/cloudflareWorker.ts`).
 * - Preserves disabled defaults (`catalogue/day1-recovery-approval.json` has
 *   `authorizationEnabled: false`) and `LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A`.
 * - Enforces proposed Option C2 January recovery ceilings:
 *     Preflight: 2,000 reads / 0 writes
 *     Runner:   23,000 reads / 28,500 writes (shared 2,000/500 incl. 30R/40W reserve)
 *     Combined: 25,000 reads / 28,500 writes
 * - Never enables live schedules, never clears kill_switch, never retries ambiguous commits,
 *   never treats unknown/missing usage counters as zero, never exposes `cursorSecret`
 *   or protected job URLs.
 */

import {
  BATCH_READ_RESERVATION,
  BATCH_WRITE_RESERVATION,
  TransactionError,
  inTransaction,
  type TransactionHooks,
} from "./catalogueRunBudget.ts";
import {
  MAX_BATCH_BYTES,
  MAX_BATCH_SIZE,
  meteredCatalogueWriter,
  splitBoundedChunks,
  type PipelineStatement,
} from "./catalogueWriteTransport.ts";
import {
  FRESHNESS_WINDOW_MS,
  MAX_ELIGIBLE_PUBLIC_JOBS,
  assertFreshnessWindow,
  computeExpectedEligibleSet,
  verifyExactEligibilitySet,
  type ExistingJobRecord,
  type IncomingBoard,
} from "./day1Eligibility.ts";
import {
  EXPECTED_PRIOR_RUN_ID,
  MONTHLY_PLANNING_READ_CEILING,
  RECOVERY_PREFLIGHT_READ_CEILING,
  validateApprovedSources,
  validateRecoveryApproval,
  validateRecoveryBudget,
  validateRecoveryUsageEvidence,
  type ApprovedSource,
  type RecoveryApprovalConfig,
  type RecoveryBudgetConfig,
  type SqlExecutor,
  type UsageEvidenceSnapshot,
} from "./day1RecoveryControl.ts";
import type {
  RecoveryCommitOutcome,
  RecoveryPublishOutcome,
  RecoveryRollbackOutcome,
  RecoveryRunnerDeps,
} from "./day1RecoveryRunner.ts";

const utf8Encoder = new TextEncoder();
const SHA256_HEX_RE = /^[a-f0-9]{64}$/;
const SAFE_CODE_RE = /^[A-Z0-9_]{3,80}$/;

function safeErrorCode(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return SAFE_CODE_RE.test(msg) ? msg : fallback;
}

export function isStrictNonNegativeSafeInt(value: unknown): value is number {
  if (value == null || typeof value === "boolean" || value === "") return false;
  if (typeof value === "number") {
    return Number.isFinite(value) && Number.isSafeInteger(value) && value >= 0;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number(value);
    return (
      Number.isFinite(parsed) && Number.isSafeInteger(parsed) && parsed >= 0
    );
  }
  return false;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  const view = new Uint8Array(digest);
  let out = "";
  for (let i = 0; i < view.length; i++) {
    out += view[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

function validateTursoTarget(url: string): URL {
  const endpoint = new URL("/v2/pipeline", url.replace(/^libsql:/, "https:"));
  if (
    !(
      ["127.0.0.1", "localhost"].includes(endpoint.hostname) ||
      (endpoint.protocol === "https:" && endpoint.hostname.endsWith(".turso.io"))
    )
  ) {
    throw Error("INVALID_TURSO_RECOVERY_TARGET");
  }
  return endpoint;
}

function decodeHranaCell(cell: any): any {
  if (!cell || cell.type === "null") return null;
  if (cell.type === "integer" || cell.type === "float") {
    const num = Number(cell.value);
    return Number.isFinite(num) ? num : null;
  }
  return cell.value;
}

function decodeHranaResultRows(result: any): Array<Record<string, any>> {
  if (!Array.isArray(result?.cols) || !Array.isArray(result?.rows)) {
    throw Error("MALFORMED_HRANA_RESULT");
  }
  return result.rows.map((row: any[]) =>
    Object.fromEntries(
      result.cols.map((col: any, idx: number) => [
        String(col?.name ?? idx),
        decodeHranaCell(row[idx]),
      ]),
    ),
  );
}

/**
 * Budget tracker strictly enforcing the proposed Option C2 January recovery
 * ceilings (23,000 R / 28,500 W runner subtotal; 2,000 R / 0 W preflight;
 * 25,000 R / 28,500 W combined). Reserves 30 R / 40 W emergency reserve in shared.
 */
export class RecoveryBudget {
  readonly config: RecoveryBudgetConfig;
  phase: string = "shared";
  stopped = false;
  readonly used: Record<string, { reads: number; writes: number }>;

  constructor(config: RecoveryBudgetConfig) {
    validateRecoveryBudget(config);
    this.config = config;
    this.used = Object.fromEntries(
      ["shared", ...Object.keys(config.sources)].map((id) => [
        id,
        { reads: 0, writes: 0 },
      ]),
    );
  }

  private phaseCap(phase: string): {
    reads: number;
    writes: number;
    reserveReads: number;
    reserveWrites: number;
  } {
    if (phase === "shared") {
      return {
        reads: this.config.shared.reads,
        writes: this.config.shared.writes,
        reserveReads: this.config.shared.ordinaryAvailableReads,
        reserveWrites: this.config.shared.ordinaryAvailableWrites,
      };
    }
    const src = this.config.sources[phase];
    if (!src) throw Error("UNAPPROVED_SOURCE");
    return {
      reads: src.reads,
      writes: src.writes,
      reserveReads: src.reads,
      reserveWrites: src.writes,
    };
  }

  reserve(reads: number, writes: number): void {
    if (this.stopped) throw Error("RECOVERY_BUDGET_STOPPED");
    if (!isStrictNonNegativeSafeInt(reads) || !isStrictNonNegativeSafeInt(writes)) {
      this.stopped = true;
      throw Error("INVALID_RESERVATION_AMOUNT");
    }
    const cap = this.phaseCap(this.phase);
    const cur = this.used[this.phase]!;
    if (
      cur.reads + reads > cap.reserveReads ||
      cur.writes + writes > cap.reserveWrites
    ) {
      this.stopped = true;
      throw Error("RECOVERY_BUDGET_RESERVATION_EXCEEDED");
    }
    const tot = this.total();
    if (
      tot.reads + reads > this.config.runnerSubtotal.reads ||
      tot.writes + writes > this.config.runnerSubtotal.writes
    ) {
      this.stopped = true;
      throw Error("RECOVERY_RUNNER_CEILING_EXCEEDED");
    }
  }

  charge(reads: number, writes: number): void {
    if (!isStrictNonNegativeSafeInt(reads) || !isStrictNonNegativeSafeInt(writes)) {
      this.stopped = true;
      throw Error("UNKNOWN_USAGE_HARD_STOP");
    }
    const cap = this.phaseCap(this.phase);
    const cur = this.used[this.phase]!;
    cur.reads += reads;
    cur.writes += writes;
    const tot = this.total();
    if (
      cur.reads > cap.reads ||
      cur.writes > cap.writes ||
      tot.reads > this.config.runnerSubtotal.reads ||
      tot.writes > this.config.runnerSubtotal.writes
    ) {
      this.stopped = true;
      throw Error("RECOVERY_BUDGET_CEILING_BREACHED");
    }
  }

  total(): { reads: number; writes: number } {
    return Object.values(this.used).reduce(
      (acc, v) => ({ reads: acc.reads + v.reads, writes: acc.writes + v.writes }),
      { reads: 0, writes: 0 },
    );
  }
}

export type PublicCatalogueSnapshotSummary = {
  generation: string;
  membershipHash: string | null;
  jobCount: number;
  companyCount: number;
  setCount: number | null;
  origin: string | null;
  importState: string | null;
  hasArchiveTable: boolean;
  hasPublicJobsTable: boolean;
  hasPublicStateTable: boolean;
  cursorSecretRedacted: true;
};

/**
 * Verifies public_catalogue_state manifest and cross-checks against catalogue_meta.
 * Always redacts `cursorSecret` before returning.
 */
export function parseAndVerifyPublicCatalogueSnapshot(input: {
  metaRows: Array<{ key: string; value: string }>;
  stateManifestJson: string | null;
  tableNames: readonly string[];
  expectedGeneration?: string;
  expectedMembershipHash?: string;
  maxEligible?: number;
}): PublicCatalogueSnapshotSummary {
  const maxEligible = input.maxEligible ?? MAX_ELIGIBLE_PUBLIC_JOBS;
  const meta = new Map<string, string>();
  for (const r of input.metaRows) {
    meta.set(String(r.key), String(r.value));
  }
  const hasArchiveTable = input.tableNames.includes("catalogue_day1_control_archive");
  const hasPublicJobsTable = input.tableNames.includes("public_jobs");
  const hasPublicStateTable = input.tableNames.includes("public_catalogue_state");
  if (!hasPublicJobsTable || !hasPublicStateTable) {
    throw Error("MISSING_PUBLIC_CATALOGUE_TABLES");
  }
  const metaGen = meta.get("public_generation") ?? "";
  if (!metaGen) throw Error("MISSING_PUBLIC_GENERATION");
  if (!input.stateManifestJson) throw Error("MISSING_PUBLIC_CATALOGUE_STATE");

  let parsed: any;
  try {
    parsed = JSON.parse(input.stateManifestJson);
  } catch {
    throw Error("INVALID_PUBLIC_CATALOGUE_STATE");
  }
  // Explicitly discard any internal cursor secret immediately.
  if (parsed && typeof parsed === "object" && "cursorSecret" in parsed) {
    delete parsed.cursorSecret;
  }

  const stateGen = typeof parsed?.generation === "string" ? parsed.generation : "";
  if (!stateGen || stateGen !== metaGen) {
    throw Error("PUBLIC_GENERATION_MISMATCH");
  }
  if (input.expectedGeneration && stateGen !== input.expectedGeneration) {
    throw Error("EXPECTED_GENERATION_CHANGED");
  }

  const membershipHash = meta.get("public_membership_hash") ?? null;
  if (
    input.expectedMembershipHash &&
    membershipHash !== input.expectedMembershipHash
  ) {
    throw Error("PUBLIC_MEMBERSHIP_HASH_MISMATCH");
  }

  const jobCount = Array.isArray(parsed?.jobs)
    ? parsed.jobs.length
    : Array.isArray(parsed?.jobIds)
      ? parsed.jobIds.length
      : Number.isSafeInteger(parsed?.jobCount)
        ? parsed.jobCount
        : -1;
  if (jobCount < 0) throw Error("INVALID_PUBLIC_JOB_COUNT");
  if (jobCount > maxEligible) throw Error("ELIGIBLE_LAUNCH_CAP_EXCEEDED");

  const companyCount = Array.isArray(parsed?.companies)
    ? parsed.companies.length
    : Number.isSafeInteger(parsed?.companyCount)
      ? parsed.companyCount
      : 0;

  const setCountRaw = meta.get("public_set_count");
  const setCount =
    setCountRaw !== undefined && /^\d+$/.test(setCountRaw)
      ? Number(setCountRaw)
      : null;

  return {
    generation: stateGen,
    membershipHash,
    jobCount,
    companyCount,
    setCount,
    origin: meta.get("public_origin") ?? null,
    importState: meta.get("import_state") ?? null,
    hasArchiveTable,
    hasPublicJobsTable,
    hasPublicStateTable,
    cursorSecretRedacted: true,
  };
}

/**
 * Verifies post-commit membership hash against sorted eligible job IDs.
 */
export async function computeMembershipHash(
  jobIds: readonly string[],
): Promise<string> {
  const sorted = [...new Set(jobIds)].sort();
  return sha256Hex(utf8Encoder.encode(JSON.stringify(sorted)));
}

export type RecoveryR2Client = {
  /** Immutable put — MUST reject overwrite if key already exists (ifNoneMatch: "*"). */
  putImmutable: (input: {
    key: string;
    body: Uint8Array;
    contentType: string;
    sha256: string;
  }) => Promise<{ etag?: string }>;
  /** Reads bytes back for integrity verification. */
  getObject: (key: string) => Promise<Uint8Array | null>;
  /** Reads object metadata for post-promotion verification. */
  headObject: (key: string) => Promise<{ sha256?: string; size?: number } | null>;
  /** Compare-and-set promotion copy without overwriting an unrelated object. */
  promoteCopy: (input: {
    sourceKey: string;
    targetKey: string;
    expectedSha256: string;
  }) => Promise<{ status: "promoted" | "ambiguous" | "failed"; error?: string }>;
};

export type SupabaseUsageClientConfig = {
  url: string;
  serviceKey: string;
  baselineMonth: string;
  baselineReads: number;
  monthlyCap?: number;
  fetcher?: typeof fetch;
  timeoutMs?: number;
};

export type TursoRecoveryClientConfig = {
  url: string;
  readToken: string;
  writeToken: string;
  fetcher?: typeof fetch;
  timeoutMs?: number;
};

export type PreflightEvidenceResult = {
  rowsRead: number;
  rowsWritten: number;
  measurementKnown: boolean;
  priorControl: { run_id: string; status: string; kill_switch: number } | null;
  sources: ApprovedSource[];
  usageEvidence: UsageEvidenceSnapshot;
  snapshot: PublicCatalogueSnapshotSummary;
};

/**
 * Executes strictly read-only Hrana /v2/pipeline queries using ONLY `readToken`.
 * Enforces exact counter validation on every statement, zero writes, and < 2,000 reads.
 */
export async function executeBoundedReadOnlyPipeline(input: {
  url: string;
  readToken: string;
  statements: Array<{ sql: string; args?: any[] }>;
  maxReads?: number;
  fetcher?: typeof fetch;
  timeoutMs?: number;
}): Promise<{
  results: Array<Array<Record<string, any>>>;
  rowsRead: number;
  rowsWritten: number;
  measurementKnown: boolean;
}> {
  const endpoint = validateTursoTarget(input.url);
  if (!input.readToken || typeof input.readToken !== "string") {
    throw Error("MISSING_TURSO_READ_TOKEN");
  }
  const maxReads = input.maxReads ?? RECOVERY_PREFLIGHT_READ_CEILING;
  for (const s of input.statements) {
    if (!/^\s*SELECT\b/i.test(s.sql)) {
      throw Error("PREFLIGHT_NON_SELECT_FORBIDDEN");
    }
    if (/\b(?:source_url|application_url|careers_url)\b/i.test(s.sql)) {
      throw Error("PREFLIGHT_PROTECTED_URL_FORBIDDEN");
    }
  }
  const payload = {
    requests: [
      ...input.statements.map((s) => ({
        type: "execute",
        stmt: {
          sql: s.sql,
          args: (s.args ?? []).map((v) =>
            v == null
              ? { type: "null" }
              : typeof v === "number"
                ? {
                    type: Number.isInteger(v) ? "integer" : "float",
                    value: String(v),
                  }
                : { type: "text", value: String(v) },
          ),
          want_rows: true,
        },
      })),
      { type: "close" },
    ],
  };

  const fetcher = input.fetcher ?? fetch;
  const response = await fetcher(endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + input.readToken,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(input.timeoutMs ?? 15_000),
  });
  if (!response.ok) {
    throw Error("PREFLIGHT_HTTP_" + response.status);
  }
  const body = (await response.json()) as any;
  if (!Array.isArray(body?.results) || body.results.length < input.statements.length) {
    throw Error("PREFLIGHT_MISSING_RESULTS");
  }

  let rowsRead = 0;
  let rowsWritten = 0;
  const results: Array<Array<Record<string, any>>> = [];
  for (let i = 0; i < input.statements.length; i++) {
    const item = body.results[i];
    if (item?.type !== "ok") {
      throw Error("PREFLIGHT_SQL_FAILED");
    }
    const res = item.response?.result;
    if (
      !res ||
      !isStrictNonNegativeSafeInt(res.rows_read) ||
      !isStrictNonNegativeSafeInt(res.rows_written)
    ) {
      throw Error("PREFLIGHT_USAGE_UNKNOWN");
    }
    rowsRead += Number(res.rows_read);
    rowsWritten += Number(res.rows_written);
    if (rowsWritten !== 0) {
      throw Error("PREFLIGHT_WRITES_FORBIDDEN");
    }
    if (rowsRead >= maxReads) {
      throw Error("PREFLIGHT_READ_CEILING_EXCEEDED");
    }
    results.push(decodeHranaResultRows(res));
  }
  return { results, rowsRead, rowsWritten, measurementKnown: true };
}

/**
 * Fetches `get_catalogue_usage_evidence` via Supabase REST RPC and validates
 * the payload fail-closed (catches SQL migration quirk where malformed p_month
 * returns `{ month: null, rowsRead: null }`).
 */
export async function fetchSupabaseUsageEvidence(input: {
  config: SupabaseUsageClientConfig;
  expectedMonth: string;
  limit?: number;
  requireHistoricalPartial?: boolean;
}): Promise<UsageEvidenceSnapshot> {
  const { config, expectedMonth } = input;
  if (!config.url || !config.serviceKey) {
    throw Error("MISSING_SUPABASE_USAGE_CONFIG");
  }
  const rpcUrl = new URL("/rest/v1/rpc/get_catalogue_usage_evidence", config.url);
  if (
    rpcUrl.protocol !== "https:" &&
    !["127.0.0.1", "localhost"].includes(rpcUrl.hostname)
  ) {
    throw Error("PRIVATE_HTTPS_REQUIRED");
  }
  const baseline =
    expectedMonth === config.baselineMonth ? config.baselineReads : 0;
  if (!isStrictNonNegativeSafeInt(baseline)) {
    throw Error("INVALID_USAGE_BASELINE");
  }
  const cap = config.monthlyCap ?? MONTHLY_PLANNING_READ_CEILING;
  const fetcher = config.fetcher ?? fetch;
  let resp: Response;
  try {
    resp = await fetcher(rpcUrl, {
      method: "POST",
      headers: {
        authorization: "Bearer " + config.serviceKey,
        apikey: config.serviceKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        p_month: expectedMonth,
        p_baseline: baseline,
        p_cap: cap,
        p_limit: input.limit ?? 50,
      }),
      signal: AbortSignal.timeout(config.timeoutMs ?? 10_000),
    });
  } catch {
    throw Error("USAGE_EVIDENCE_REQUEST_FAILED");
  }
  if (!resp.ok) {
    throw Error("USAGE_EVIDENCE_HTTP_" + resp.status);
  }
  let raw: any;
  try {
    raw = await resp.json();
  } catch {
    throw Error("USAGE_EVIDENCE_MALFORMED_JSON");
  }
  if (!raw || typeof raw !== "object") {
    throw Error("USAGE_EVIDENCE_INVALID_PAYLOAD");
  }
  // Normalize and validate fail-closed (null month/rowsRead rejected!).
  const snapshot: UsageEvidenceSnapshot = {
    month: raw.month,
    rowsRead: raw.rowsRead,
    cap: raw.cap,
    incomplete: raw.incomplete,
    partialEventCount: raw.partialEventCount,
    partialEvents: raw.partialEvents,
    truncated: raw.truncated,
  };
  validateRecoveryUsageEvidence(snapshot, expectedMonth, {
    ...(input.requireHistoricalPartial !== undefined
      ? { requireHistoricalPartial: input.requireHistoricalPartial }
      : {}),
  });
  return snapshot;
}

/**
 * Records final usage event to `record_catalogue_usage` using action `day1_manual`.
 * Refuses to coerce completely unknown usage (`rowsRead === null`) to zero.
 */
export async function recordSupabaseRecoveryUsage(input: {
  config: SupabaseUsageClientConfig;
  event: {
    requestId: string;
    at: string;
    rowsRead: number | null;
    measurement: "complete" | "partial" | "unknown";
  };
}): Promise<
  | { recorded: true; duplicate: boolean; incomplete: boolean; rowsRead: number }
  | { recorded: false; reason: "UNKNOWN_USAGE_NOT_COERCED_TO_ZERO" }
> {
  const { config, event } = input;
  if (event.measurement === "unknown" || event.rowsRead === null) {
    return { recorded: false, reason: "UNKNOWN_USAGE_NOT_COERCED_TO_ZERO" };
  }
  if (!isStrictNonNegativeSafeInt(event.rowsRead)) {
    return { recorded: false, reason: "UNKNOWN_USAGE_NOT_COERCED_TO_ZERO" };
  }
  if (!/^[a-zA-Z0-9_-]{8,100}$/.test(event.requestId)) {
    throw Error("INVALID_USAGE_REQUEST_ID");
  }
  const rpcUrl = new URL("/rest/v1/rpc/record_catalogue_usage", config.url);
  if (
    rpcUrl.protocol !== "https:" &&
    !["127.0.0.1", "localhost"].includes(rpcUrl.hostname)
  ) {
    throw Error("PRIVATE_HTTPS_REQUIRED");
  }
  const month = event.at.slice(0, 7);
  const baseline = month === config.baselineMonth ? config.baselineReads : 0;
  const fetcher = config.fetcher ?? fetch;
  let resp: Response;
  try {
    resp = await fetcher(rpcUrl, {
      method: "POST",
      headers: {
        authorization: "Bearer " + config.serviceKey,
        apikey: config.serviceKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        p_request_id: event.requestId,
        p_at: event.at,
        p_action: "day1_manual",
        p_rows_read: event.rowsRead,
        p_partial: event.measurement === "partial",
        p_baseline: baseline,
        p_cap: config.monthlyCap ?? 500_000_000,
      }),
      signal: AbortSignal.timeout(config.timeoutMs ?? 10_000),
    });
  } catch {
    throw Error("USAGE_RECORD_REQUEST_FAILED");
  }
  if (!resp.ok) {
    throw Error("USAGE_RECORD_HTTP_" + resp.status);
  }
  const body = (await resp.json()) as any;
  if (!body || typeof body !== "object" || !isStrictNonNegativeSafeInt(body.rowsRead)) {
    throw Error("USAGE_RECORD_MALFORMED_RESPONSE");
  }
  return {
    recorded: true,
    duplicate: !!body.duplicate,
    incomplete: !!body.incomplete,
    rowsRead: Number(body.rowsRead),
  };
}

/**
 * Verifies an R2 backup payload with immutable staging write, full download
 * read-back SHA-256 verification, and compare-and-set promotion with explicit
 * `ambiguous_promotion` handling (never retried blindly).
 */
export async function uploadVerifyAndPromoteBackup(input: {
  r2: RecoveryR2Client;
  stagingKey: string;
  targetKey: string;
  bytes: Uint8Array;
  contentType?: string;
}): Promise<{ sha256: string; bytes: number; outcome: RecoveryPublishOutcome }> {
  const checksum = await sha256Hex(input.bytes);
  await input.r2.putImmutable({
    key: input.stagingKey,
    body: input.bytes,
    contentType: input.contentType ?? "application/gzip",
    sha256: checksum,
  });

  const downloaded = await input.r2.getObject(input.stagingKey);
  if (!downloaded) {
    return {
      sha256: checksum,
      bytes: input.bytes.byteLength,
      outcome: { status: "failed", error: "R2_READBACK_MISSING" },
    };
  }
  const readBackHash = await sha256Hex(downloaded);
  if (readBackHash !== checksum) {
    return {
      sha256: checksum,
      bytes: input.bytes.byteLength,
      outcome: { status: "failed", error: "R2_DOWNLOAD_CHECKSUM_FAILED" },
    };
  }

  let promo: { status: "promoted" | "ambiguous" | "failed"; error?: string };
  try {
    promo = await input.r2.promoteCopy({
      sourceKey: input.stagingKey,
      targetKey: input.targetKey,
      expectedSha256: checksum,
    });
  } catch (err) {
    return {
      sha256: checksum,
      bytes: input.bytes.byteLength,
      outcome: {
        status: "ambiguous_promotion",
        error: safeErrorCode(err, "AMBIGUOUS_PROMOTION"),
      },
    };
  }

  if (promo.status === "ambiguous") {
    return {
      sha256: checksum,
      bytes: input.bytes.byteLength,
      outcome: {
        status: "ambiguous_promotion",
        error: safeErrorCode(promo.error, "AMBIGUOUS_PROMOTION"),
      },
    };
  }
  if (promo.status === "failed") {
    return {
      sha256: checksum,
      bytes: input.bytes.byteLength,
      outcome: {
        status: "failed",
        error: safeErrorCode(promo.error, "DAILY_BACKUP_PROMOTION_FAILED"),
      },
    };
  }

  const head = await input.r2.headObject(input.targetKey);
  if (!head || !head.sha256 || !SHA256_HEX_RE.test(head.sha256) || head.sha256 !== checksum) {
    return {
      sha256: checksum,
      bytes: input.bytes.byteLength,
      outcome: {
        status: "ambiguous_promotion",
        error: "PROMOTION_HEAD_VERIFY_MISMATCH",
      },
    };
  }

  return {
    sha256: checksum,
    bytes: input.bytes.byteLength,
    outcome: { status: "published", generation: checksum },
  };
}

export type Day1RecoveryAdapterOptions = {
  argv: readonly string[];
  approval: RecoveryApprovalConfig;
  budget: RecoveryBudgetConfig;
  controlDb: SqlExecutor;
  expectedMonth: string;
  turso: TursoRecoveryClientConfig;
  supabase: SupabaseUsageClientConfig;
  r2: RecoveryR2Client;
  existingJobs: ExistingJobRecord[];
  incomingBoards: IncomingBoard[];
  buildBackupBytes: (input: {
    recoveryRunId: string;
    generation: string;
    eligibleIds: string[];
  }) => Promise<{ bytes: Uint8Array; stagingKey: string; targetKey: string }>;
  /** Executes domain import statements inside the metered BEGIN IMMEDIATE tx. */
  runImportStatements?: (ctx: {
    tx: {
      execute: (s: PipelineStatement) => Promise<any>;
      batch: (ss: PipelineStatement[]) => Promise<any[]>;
    };
    budget: RecoveryBudget;
    boards: IncomingBoard[];
    expectedEligibleIds: string[];
  }) => Promise<{
    actualEligibleIds: string[];
    actualJobsForFreshness: Array<{ id: string; lastCheckedAt: string | null | undefined }>;
    newGeneration: string;
    actualMembershipHash: string;
  }>;
  expectedInitialGeneration?: string;
  expectedInitialMembershipHash?: string;
  now?: () => string;
  isAborted?: () => boolean;
  onUnknownUsage?: (event: { requestId: string; at: string }) => void;
};

/**
 * Factory building a complete portable `RecoveryRunnerDeps` wired to
 * Turso (read-only preflight + metered FIFO writer), Supabase usage RPCs,
 * and private R2 backup verification/promotion.
 *
 * Uses caller-injected fetchers and R2 clients so local testing is 100% isolated.
 */
export function createDay1RecoveryAdapter(
  options: Day1RecoveryAdapterOptions,
): {
  deps: RecoveryRunnerDeps;
  budget: RecoveryBudget;
  getLastPreflight: () => PreflightEvidenceResult | null;
  getLastBackupVerification: () => {
    sha256: string;
    bytes: number;
    outcome: RecoveryPublishOutcome;
  } | null;
  getUnknownUsageEvents: () => Array<{ requestId: string; at: string }>;
  close: () => Promise<void>;
} {
  validateRecoveryBudget(options.budget);
  const recoveryBudget = new RecoveryBudget(options.budget);
  const nowIso = options.now ?? (() => new Date().toISOString());

  let lastPreflight: PreflightEvidenceResult | null = null;
  let lastBackup: {
    sha256: string;
    bytes: number;
    outcome: RecoveryPublishOutcome;
  } | null = null;
  const unknownUsageEvents: Array<{ requestId: string; at: string }> = [];
  let committedState: {
    generation: string;
    eligibleIds: string[];
  } | null = null;

  // Bind writer lazily inside executeRecoveryTransaction so preflight never
  // instantiates or touches the write credential!
  let writer: ReturnType<typeof meteredCatalogueWriter> | null = null;
  let activeTxRollback: (() => Promise<void>) | null = null;

  const inspectPreflight = async (): Promise<PreflightEvidenceResult> => {
    const approvedIds = options.approval.approvedSources.map((s) => s.id);
    validateApprovedSources(options.approval.approvedSources);

    // Strictly SELECT-only, zero protected URLs, bounded PK/index lookups.
    const queryResult = await executeBoundedReadOnlyPipeline({
      url: options.turso.url,
      readToken: options.turso.readToken,
      ...(options.turso.fetcher !== undefined ? { fetcher: options.turso.fetcher } : {}),
      ...(options.turso.timeoutMs !== undefined ? { timeoutMs: options.turso.timeoutMs } : {}),
      maxReads: RECOVERY_PREFLIGHT_READ_CEILING,
      statements: [
        {
          sql: "SELECT id, kill_switch, run_id, status FROM catalogue_day1_control WHERE id=1",
        },
        {
          sql: "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('catalogue_day1_control_archive','public_jobs','public_catalogue_state')",
        },
        {
          sql: "SELECT key, value FROM catalogue_meta WHERE key IN ('public_origin','public_generation','public_membership_hash','public_set_count','import_state','worker_last_run')",
        },
        {
          sql: "SELECT s.id, c.name, s.provider, s.enabled, s.snapshot_count, s.last_error FROM catalogue_sources s JOIN catalogue_companies c ON c.id = s.company_id WHERE s.id IN (?,?,?)",
          args: approvedIds,
        },
        {
          sql: "SELECT manifest FROM public_catalogue_state WHERE id=1",
        },
      ],
    });

    const [controlRows, tableRows, metaRows, sourceRows, stateRows] =
      queryResult.results;
    const priorRow = controlRows?.[0] ?? null;
    const priorControl = priorRow
      ? {
          run_id: String(priorRow.run_id ?? ""),
          status: String(priorRow.status ?? ""),
          kill_switch: Number(priorRow.kill_switch),
        }
      : null;

    // Preserve exact canonical order expected by validateApprovedSources.
    const sourceById = new Map<string, ApprovedSource>();
    for (const r of sourceRows ?? []) {
      sourceById.set(String(r.id), {
        id: String(r.id),
        name: String(r.name),
        provider: String(r.provider),
      });
    }
    const sources: ApprovedSource[] = [];
    for (const expected of options.approval.approvedSources) {
      const found = sourceById.get(expected.id);
      if (found) sources.push(found);
    }
    if ((sourceRows?.length ?? 0) !== sources.length) {
      throw Error("UNEXPECTED_PREFLIGHT_SOURCE_ROWS");
    }

    const tableNames = (tableRows ?? []).map((r) => String(r.name));
    const snapshot = parseAndVerifyPublicCatalogueSnapshot({
      metaRows: (metaRows ?? []).map((r) => ({
        key: String(r.key),
        value: String(r.value),
      })),
      stateManifestJson:
        typeof stateRows?.[0]?.manifest === "string"
          ? stateRows[0].manifest
          : null,
      tableNames,
      ...(options.expectedInitialGeneration !== undefined
        ? { expectedGeneration: options.expectedInitialGeneration }
        : {}),
      ...(options.expectedInitialMembershipHash !== undefined
        ? { expectedMembershipHash: options.expectedInitialMembershipHash }
        : {}),
      maxEligible: MAX_ELIGIBLE_PUBLIC_JOBS,
    });

    const usageEvidence = await fetchSupabaseUsageEvidence({
      config: options.supabase,
      expectedMonth: options.expectedMonth,
    });

    lastPreflight = {
      rowsRead: queryResult.rowsRead,
      rowsWritten: queryResult.rowsWritten,
      measurementKnown: queryResult.measurementKnown,
      priorControl,
      sources,
      usageEvidence,
      snapshot,
    };
    return lastPreflight;
  };

  const executeRecoveryTransaction = async (): Promise<{
    commit: RecoveryCommitOutcome;
    rowsRead: number | null;
    rowsWritten: number | null;
    measurementKnown: boolean;
  }> => {
    // Re-validate approval and board invariants BEFORE opening write transport.
    validateRecoveryApproval(options.approval, options.budget, {
      requireEnabled: true,
    });
    const approvedIds = options.approval.approvedSources.map((s) => s.id);
    if (options.incomingBoards.length !== approvedIds.length) {
      return {
        commit: { status: "failed", error: "INVALID_BOARD_COUNT" },
        rowsRead: 0,
        rowsWritten: 0,
        measurementKnown: true,
      };
    }
    for (const b of options.incomingBoards) {
      if (!approvedIds.includes(b.sourceId)) {
        return {
          commit: { status: "failed", error: "UNAPPROVED_SOURCE" },
          rowsRead: 0,
          rowsWritten: 0,
          measurementKnown: true,
        };
      }
      if (!b.complete) {
        return {
          commit: { status: "failed", error: "INCOMPLETE_EMPLOYER_BOARD" },
          rowsRead: 0,
          rowsWritten: 0,
          measurementKnown: true,
        };
      }
      if (b.jobs.length < 20 || b.jobs.length > 100) {
        return {
          commit: { status: "failed", error: "BOARD_COVERAGE_OUT_OF_RANGE" },
          rowsRead: 0,
          rowsWritten: 0,
          measurementKnown: true,
        };
      }
    }

    const clockIso = nowIso();
    const expectedEligibility = computeExpectedEligibleSet({
      existingJobs: options.existingJobs,
      incomingBoards: options.incomingBoards,
      approvedSourceIds: approvedIds,
      now: clockIso,
      windowMs: FRESHNESS_WINDOW_MS,
      maxEligible: MAX_ELIGIBLE_PUBLIC_JOBS,
    });

    // Pass injected fetcher directly so concurrent isolated tests never race on globalThis.fetch.
    try {
      writer = meteredCatalogueWriter(
        options.turso.url,
        options.turso.writeToken,
        options.turso.fetcher,
      );

      const meteredDb = {
        get measurementKnown() {
          return writer!.measurementKnown;
        },
        get lastCommitStatus() {
          return writer!.lastCommitStatus;
        },
        transaction: async () => {
          recoveryBudget.phase = "shared";
          recoveryBudget.reserve(2, 2);
          const br = writer!.rowsRead;
          const bw = writer!.rowsWritten;
          let tx: Awaited<ReturnType<typeof writer.transaction>>;
          try {
            tx = await writer!.transaction();
          } finally {
            recoveryBudget.charge(writer!.rowsRead - br, writer!.rowsWritten - bw);
          }
          activeTxRollback = async () => {
            await tx.rollback();
          };
          return {
            execute: async (s: PipelineStatement) => {
              recoveryBudget.reserve(40, 256);
              const sr = writer!.rowsRead;
              const sw = writer!.rowsWritten;
              try {
                return await tx.execute(s);
              } finally {
                recoveryBudget.charge(
                  writer!.rowsRead - sr,
                  writer!.rowsWritten - sw,
                );
              }
            },
            batch: async (ss: PipelineStatement[]) => {
              const chunks = splitBoundedChunks(ss, {
                maxSize: MAX_BATCH_SIZE,
                maxBytes: MAX_BATCH_BYTES,
              });
              const out: any[] = [];
              for (const chunk of chunks) {
                if (options.isAborted?.()) {
                  throw Error("RECOVERY_ABORTED_BEFORE_BATCH");
                }
                recoveryBudget.reserve(
                  BATCH_READ_RESERVATION,
                  BATCH_WRITE_RESERVATION,
                );
                const cr = writer!.rowsRead;
                const cw = writer!.rowsWritten;
                try {
                  out.push(...(await tx.batch(chunk)));
                } finally {
                  recoveryBudget.charge(
                    writer!.rowsRead - cr,
                    writer!.rowsWritten - cw,
                  );
                }
              }
              return out;
            },
            commit: async () => {
              recoveryBudget.phase = "shared";
              recoveryBudget.reserve(2, 2);
              const cr = writer!.rowsRead;
              const cw = writer!.rowsWritten;
              try {
                await tx.commit();
              } finally {
                if (writer!.measurementKnown) {
                  recoveryBudget.charge(
                    writer!.rowsRead - cr,
                    writer!.rowsWritten - cw,
                  );
                } else {
                  recoveryBudget.stopped = true;
                }
              }
            },
            rollback: async () => {
              await tx.rollback();
            },
          };
        },
      };

      const hooks: TransactionHooks = {
        ...(options.isAborted !== undefined ? { isAborted: options.isAborted } : {}),
      };
      const expectedMembershipHash = await computeMembershipHash(
        expectedEligibility.expectedIds,
      );

      const outcome = await inTransaction(
        meteredDb,
        async (tx) => {
          const importResult = options.runImportStatements
            ? await options.runImportStatements({
                tx,
                budget: recoveryBudget,
                boards: options.incomingBoards,
                expectedEligibleIds: expectedEligibility.expectedIds,
              })
            : {
                actualEligibleIds: expectedEligibility.expectedIds,
                actualJobsForFreshness: expectedEligibility.expectedIds.map((id) => ({
                  id,
                  lastCheckedAt: clockIso,
                })),
                newGeneration: `recovery-gen-${options.approval.recoveryRunId}`,
                actualMembershipHash: expectedMembershipHash,
              };

          // Pre-COMMIT verification prevents committing stale, mismatched, or duplicate public catalogues.
          const freshness = assertFreshnessWindow(
            importResult.actualJobsForFreshness,
            clockIso,
            FRESHNESS_WINDOW_MS,
          );
          if (freshness.staleIds.length > 0 || freshness.invalidIds.length > 0) {
            throw Error("PUBLIC_FRESHNESS_CHECK_FAILED");
          }
          const setCheck = verifyExactEligibilitySet(
            expectedEligibility.expectedIds,
            importResult.actualEligibleIds,
            MAX_ELIGIBLE_PUBLIC_JOBS,
          );
          if (!setCheck.ok) {
            throw Error("ELIGIBLE_ID_SET_MISMATCH");
          }
          if (importResult.actualMembershipHash !== expectedMembershipHash) {
            throw Error("PUBLIC_MEMBERSHIP_HASH_MISMATCH");
          }
          return importResult;
        },
        hooks,
      );

      committedState = {
        generation: outcome.value.newGeneration,
        eligibleIds: expectedEligibility.expectedIds,
      };
      activeTxRollback = null;
      return {
        commit: { status: "confirmed" },
        rowsRead: writer.rowsRead,
        rowsWritten: writer.rowsWritten,
        measurementKnown: writer.measurementKnown,
      };
    } catch (err) {
      if (err instanceof TransactionError) {
        const known = writer ? writer.measurementKnown : true;
        const readVal = writer ? (writer.rowsRead > 0 || known ? writer.rowsRead : null) : 0;
        const writeVal = writer ? (writer.rowsWritten > 0 || known ? writer.rowsWritten : null) : 0;
        if (err.outcome === "ambiguous_commit") {
          activeTxRollback = null;
          return {
            commit: {
              status: "ambiguous",
              error: safeErrorCode(err, "AMBIGUOUS_COMMIT_OUTCOME"),
            },
            rowsRead: readVal,
            rowsWritten: writeVal,
            measurementKnown: false,
          };
        }
        // If inTransaction already confirmed rollback, keep handle as no-op so
        // runDay1RecoveryFlow records confirmed rollback cleanly without double-ROLLBACK.
        if (err.outcome === "confirmed_rollback") {
          activeTxRollback = async () => {};
        }
        return {
          commit: {
            status: "failed",
            error: safeErrorCode(err, "RECOVERY_TRANSACTION_FAILED"),
          },
          rowsRead: readVal,
          rowsWritten: writeVal,
          measurementKnown: known,
        };
      }
      const known = writer ? writer.measurementKnown : false;
      return {
        commit: {
          status: "failed",
          error: safeErrorCode(err, "RECOVERY_TRANSACTION_FAILED"),
        },
        rowsRead: writer ? (writer.rowsRead > 0 || known ? writer.rowsRead : null) : null,
        rowsWritten: writer ? (writer.rowsWritten > 0 || known ? writer.rowsWritten : null) : null,
        measurementKnown: known,
      };
    }
  };

  const rollbackTransaction = async (): Promise<RecoveryRollbackOutcome> => {
    if (!activeTxRollback) {
      return { status: "unconfirmed", error: "NO_ACTIVE_ROLLBACK_HANDLE" };
    }
    try {
      await activeTxRollback();
      activeTxRollback = null;
      return { status: "confirmed" };
    } catch (err) {
      return {
        status: "unconfirmed",
        error: safeErrorCode(err, "ROLLBACK_UNCONFIRMED"),
      };
    }
  };

  const publishAfterCommit = async (
    recoveryRunId: string,
  ): Promise<RecoveryPublishOutcome> => {
    if (!committedState) {
      return { status: "failed", error: "MISSING_COMMITTED_STATE" };
    }
    const backup = await options.buildBackupBytes({
      recoveryRunId,
      generation: committedState.generation,
      eligibleIds: committedState.eligibleIds,
    });
    lastBackup = await uploadVerifyAndPromoteBackup({
      r2: options.r2,
      stagingKey: backup.stagingKey,
      targetKey: backup.targetKey,
      bytes: backup.bytes,
    });
    return lastBackup.outcome;
  };

  const recordFinalUsage = async (event: {
    requestId: string;
    rowsRead: number | null;
    measurement: "complete" | "partial" | "unknown";
  }) => {
    const at = nowIso();
    const res = await recordSupabaseRecoveryUsage({
      config: options.supabase,
      event: {
        requestId: event.requestId,
        at,
        rowsRead: event.rowsRead,
        measurement: event.measurement,
      },
    });
    if (!res.recorded) {
      const rec = { requestId: event.requestId, at };
      unknownUsageEvents.push(rec);
      options.onUnknownUsage?.(rec);
    }
  };

  const recordControlState = async (state: {
    runId: string;
    status: string;
    logJson: string;
  }) => {
    if (!writer) return;
    // Never dispatch recovery_control SQL over an active/ambiguous transaction baton.
    // kill_switch=1 was already persisted by executeAtomicRecoveryTransition.
    if (writer.inTransaction) {
      return;
    }
    if (state.status === "completed_awaiting_confirmation") {
      await writer.recovery.recordAwaitingConfirmation({
        runId: state.runId,
        logJson: state.logJson,
      });
    } else {
      // Keeps kill_switch=1 for aborted, ambiguous_commit, committed_incomplete.
      await writer.recovery.recordAbortState({
        runId: state.runId,
        logJson: state.logJson,
      });
    }
  };

  const deps: RecoveryRunnerDeps = {
    argv: options.argv,
    approval: options.approval,
    budget: options.budget,
    db: options.controlDb,
    expectedMonth: options.expectedMonth,
    now: nowIso,
    ...(options.isAborted !== undefined ? { isAborted: options.isAborted } : {}),
    inspectPreflight,
    executeRecoveryTransaction,
    rollbackTransaction,
    publishAfterCommit,
    recordFinalUsage,
    recordControlState,
  };

  return {
    deps,
    budget: recoveryBudget,
    getLastPreflight: () => lastPreflight,
    getLastBackupVerification: () => lastBackup,
    getUnknownUsageEvents: () => [...unknownUsageEvents],
    close: async () => {
      if (writer) await writer.close();
    },
  };
}

export { EXPECTED_PRIOR_RUN_ID };
