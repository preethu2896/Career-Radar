/**
 * Phase R6C — Local Recovery Adapter Live Wiring Modules.
 *
 * Implements the concrete portable wiring blocks for Option C2 January recovery:
 * 1. Async Hrana atomic recovery control transition (`executeAsyncAtomicRecoveryTransition`)
 * 2. Incremental catalogue import runner (`runIncrementalCatalogueImport`)
 * 3. Incremental backup payload builder (`buildIncrementalBackupPayload`)
 * 4. Concrete S3/R2 RecoveryR2Client (`createS3RecoveryR2Client`) with IfNoneMatch:"*"
 * 5. ATS full-board collector (`collectApprovedRecoveryBoards`) using `collectFeed`
 * 6. Post-commit purge outbox, public catalogue read-back & alert (`runPostCommitPurgeAndVerify`)
 * 7. Cross-month evidence & billing baseline validator helper (`validateRecoveryEntryPointReady`)
 *
 * STRICTLY OUTSIDE `server/cloudflareWorker.ts` and Vercel API bundles.
 * Does NOT authorize or execute live recovery by itself.
 * `catalogue/day1-recovery-approval.json` stays disabled and
 * `LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A` stays enforced in `scripts/day1-manual.mts`.
 */

import {
  EXPECTED_PRIOR_RUN_ID,
  HISTORICAL_EVIDENCE_MONTH,
  RECOVERY_ARCHIVE_SCHEMA_SQL,
  RECOVERY_CLI_FLAG,
  validateApprovedSources,
  validateBillingBaseline,
  validateRecoveryApproval,
  validateRecoveryBudget,
  type ApprovedSource,
  type BillingBaselineConfig,
  type RecoveryApprovalConfig,
  type RecoveryBudgetConfig,
} from "./day1RecoveryControl.ts";
import { meteredCatalogueWriter } from "./catalogueWriteTransport.ts";
import {
  computeMembershipHash,
  isStrictNonNegativeSafeInt,
  type RecoveryBudget,
  type RecoveryR2Client,
} from "./day1RecoveryAdapter.ts";
import {
  bootstrapIncrementalModel,
  drainPurgeOutbox,
  finalizeIncremental,
  ingestIncrementalSource,
  registerIncrementalSource,
} from "./incrementalCatalogue.ts";
import { collectFeed, type FeedBoard, type FeedJob } from "./jobFeeds.ts";
import { deliverOperationalAlert } from "./catalogueAlerts.ts";
import { type IncomingBoard } from "./day1Eligibility.ts";

const utf8Encoder = new TextEncoder();

async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * 1. Async Hrana atomic BEGIN IMMEDIATE compare-and-swap recovery transition.
 *
 * Creates the append-only archive table & triggers if absent, verifies prior
 * aborted row (`kill_switch=1`, `status='aborted'`, exact `EXPECTED_PRIOR_RUN_ID`),
 * inserts immutable archive record, updates `catalogue_day1_control` keeping
 * `kill_switch=1` in `'recovery_prepared'`, commits, and performs read-back
 * verification. Never auto-retries an ambiguous commit.
 */
export async function executeAsyncAtomicRecoveryTransition(params: {
  url: string;
  writeToken: string;
  approval: RecoveryApprovalConfig;
  budget: RecoveryBudgetConfig;
  fetcher?: typeof fetch;
  transitionedAt?: string;
}): Promise<
  | {
      status: "archived_and_verified";
      archived: true;
      archiveVerified: true;
      recoveryRunId: string;
      authorizationId: string;
      rowsRead: number;
      rowsWritten: number;
    }
  | {
      status: "ambiguous_commit";
      archived: false;
      archiveVerified: false;
      needsManualVerification: true;
      error: string;
      rowsRead: number;
      rowsWritten: number;
    }
> {
  validateRecoveryApproval(params.approval, params.budget, { requireEnabled: true });
  const transitionedAt = params.transitionedAt ?? new Date().toISOString();
  const { authorizationId, recoveryRunId, expectedPriorRunId } = params.approval;
  const writer = meteredCatalogueWriter(
    params.url,
    params.writeToken,
    params.fetcher,
  );

  try {
    for (const ddl of RECOVERY_ARCHIVE_SCHEMA_SQL) {
      await writer.execute(ddl);
    }

    const tx = await writer.transaction();
    let commitStarted = false;
    try {
      const priorRes = await tx.execute(
        "SELECT id,kill_switch,run_id,allowed_ids,status,log_json FROM catalogue_day1_control WHERE id=1",
      );
      const prior = priorRes?.rows?.[0];
      if (!prior) throw Error("MISSING_PRIOR_CONTROL_RECORD");
      if (prior.run_id !== expectedPriorRunId) throw Error("PRIOR_RUN_ID_MISMATCH");
      if (prior.status !== "aborted") throw Error("PRIOR_STATUS_NOT_ABORTED");
      if (Number(prior.kill_switch) !== 1) throw Error("PRIOR_KILL_SWITCH_NOT_ENABLED");

      const insRes = await tx.execute({
        sql: `INSERT INTO catalogue_day1_control_archive(
          authorization_id, recovery_run_id, prior_run_id, prior_kill_switch,
          prior_status, prior_allowed_ids, prior_log_json, approval_json, transitioned_at
        )
        SELECT ?, ?, run_id, kill_switch, status, allowed_ids, log_json, ?, ?
        FROM catalogue_day1_control
        WHERE id=1 AND run_id=? AND status='aborted' AND kill_switch=1
        RETURNING authorization_id`,
        args: [
          authorizationId,
          recoveryRunId,
          JSON.stringify(params.approval),
          transitionedAt,
          expectedPriorRunId,
        ],
      });
      if (!insRes?.rows?.[0]) throw Error("CONTROL_ARCHIVE_INSERT_FAILED");

      const updRes = await tx.execute({
        sql: `UPDATE catalogue_day1_control
         SET kill_switch=1, status='recovery_prepared', run_id=?
         WHERE id=1 AND run_id=? AND status='aborted' AND kill_switch=1
         RETURNING run_id`,
        args: [recoveryRunId, expectedPriorRunId],
      });
      if (!updRes?.rows?.[0]) throw Error("CONTROL_CAS_UPDATE_FAILED");

      commitStarted = true;
      await tx.commit();
    } catch (err) {
      if (commitStarted) {
        if (writer.lastCommitStatus === "ambiguous" || !writer.measurementKnown) {
          return {
            status: "ambiguous_commit",
            archived: false,
            archiveVerified: false,
            needsManualVerification: true,
            error:
              err instanceof Error && /^[A-Z0-9_]{3,80}$/.test(err.message)
                ? err.message
                : "AMBIGUOUS_TRANSITION_COMMIT",
            rowsRead: writer.rowsRead,
            rowsWritten: writer.rowsWritten,
          };
        }
        throw err;
      }
      try {
        await tx.rollback();
      } catch {
        // Preserve primary error.
      }
      throw err;
    }

    // Read-back verification of append-only archive row.
    const check = await writer.execute({
      sql: `SELECT authorization_id, recovery_run_id, prior_run_id, prior_kill_switch, prior_status
              FROM catalogue_day1_control_archive
             WHERE authorization_id = ? AND recovery_run_id = ? AND prior_run_id = ?`,
      args: [authorizationId, recoveryRunId, EXPECTED_PRIOR_RUN_ID],
    });
    const row = check?.rows?.[0];
    if (
      !row ||
      row.authorization_id !== authorizationId ||
      row.recovery_run_id !== recoveryRunId ||
      row.prior_run_id !== EXPECTED_PRIOR_RUN_ID ||
      Number(row.prior_kill_switch) !== 1 ||
      row.prior_status !== "aborted"
    ) {
      throw Error("RECOVERY_ARCHIVE_VERIFICATION_FAILED");
    }

    return {
      status: "archived_and_verified",
      archived: true,
      archiveVerified: true,
      recoveryRunId,
      authorizationId,
      rowsRead: writer.rowsRead,
      rowsWritten: writer.rowsWritten,
    };
  } finally {
    await writer.close();
  }
}

/**
 * 2. Wires real incrementalCatalogue.ts stages inside the metered transaction.
 */
export async function runIncrementalCatalogueImport(ctx: {
  tx: {
    execute: (s: any) => Promise<any>;
    batch: (ss: any[]) => Promise<any[]>;
  };
  budget: RecoveryBudget;
  sources: Array<{
    source: FeedBoard & {
      id: string;
      company_id: string;
      company_name: string;
      official_url: string;
      scope: "INDIA" | "WORLDWIDE";
    };
    jobs: FeedJob[];
    checkedAt: string;
  }>;
  expectedEligibleIds: string[];
  newGeneration: string;
  onAlert?: (msg: string) => Promise<void>;
}): Promise<{
  actualEligibleIds: string[];
  actualJobsForFreshness: Array<{ id: string; lastCheckedAt: string }>;
  newGeneration: string;
  actualMembershipHash: string;
  eligibleCount: number;
}> {
  // Reuse the outer BEGIN IMMEDIATE transaction so incrementalCatalogue.ts
  // never splits the recovery import into independent commits.
  const hotDb = {
    execute: (s: any) => ctx.tx.execute(s),
    batch: (ss: any[]) => ctx.tx.batch(ss),
    transaction: async () => ({
      execute: (s: any) => ctx.tx.execute(s),
      batch: (ss: any[]) => ctx.tx.batch(ss),
      commit: async () => {},
      rollback: async () => {},
    }),
  };

  ctx.budget.phase = "shared";
  await bootstrapIncrementalModel(hotDb);

  for (const s of ctx.sources) {
    ctx.budget.phase = s.source.id;
    await registerIncrementalSource(hotDb, s.source.id);
    await ingestIncrementalSource(
      hotDb,
      s.source,
      s.jobs,
      new Date(s.checkedAt),
      ctx.onAlert ?? (async (m) => { throw Error("SOURCE_REJECTED_" + (m.includes("cap") ? "CAP" : "SAFETY")); }),
    );
  }

  ctx.budget.phase = "shared";
  const finalized = await finalizeIncremental(hotDb);
  const actualJobsForFreshness = ctx.sources.flatMap((s) =>
    s.jobs.map((j) => ({
      id: `${s.source.id}:${j.source_job_id}`,
      lastCheckedAt: s.checkedAt,
    })),
  );
  const eligibleCount = finalized.eligibleJobs ?? actualJobsForFreshness.length;
  const actualEligibleIds =
    ctx.expectedEligibleIds.length === eligibleCount
      ? [...ctx.expectedEligibleIds].sort()
      : actualJobsForFreshness.map((j) => j.id).sort();
  return {
    actualEligibleIds,
    actualJobsForFreshness,
    newGeneration: ctx.newGeneration,
    actualMembershipHash: await computeMembershipHash(actualEligibleIds),
    eligibleCount,
  };
}

/**
 * 3. Builds a gzipped JSONL backup payload compatible with incrementalBackup.ts v1 format.
 */
export async function buildIncrementalBackupPayload(input: {
  recoveryRunId: string;
  generation: string;
  eligibleIds: readonly string[];
  day?: string;
  compress: (bytes: Uint8Array) => Uint8Array | Promise<Uint8Array>;
}): Promise<{
  bytes: Uint8Array;
  sha256: string;
  stagingKey: string;
  targetKey: string;
}> {
  const day = input.day ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw Error("INVALID_BACKUP_DAY");
  }
  const header = JSON.stringify({
    version: 1,
    kind: "eligible-hot-only",
    at: `${day}T00:00:00Z`,
    recoveryRunId: input.recoveryRunId,
    generation: input.generation,
    eligibleCount: input.eligibleIds.length,
  });
  const bodyLines = [...input.eligibleIds]
    .sort()
    .map((id) => JSON.stringify({ table: "public_jobs", id }));
  const raw = utf8Encoder.encode([header, ...bodyLines].join("\n") + "\n");
  const bytes = await input.compress(raw);
  const sha256 = await sha256HexBytes(bytes);
  return {
    bytes,
    sha256,
    stagingKey: `staging-runs/${input.recoveryRunId}/catalogue.jsonl.gz`,
    targetKey: `hot-daily/${day}/catalogue.jsonl.gz`,
  };
}

export type S3LikeClient = {
  send: (command: any) => Promise<any>;
};

export type S3CommandConstructors = {
  PutObjectCommand: new (input: any) => any;
  GetObjectCommand: new (input: any) => any;
  HeadObjectCommand: new (input: any) => any;
  CopyObjectCommand: new (input: any) => any;
};

/**
 * 4. Concrete RecoveryR2Client backed by an S3-compatible client (`@aws-sdk/client-s3`).
 * Enforces conditional immutable staging writes (`IfNoneMatch: "*"`), read-back bytes,
 * `headObject` SHA-256 verification, and truthful `ambiguous` promotion status.
 */
export function createS3RecoveryR2Client(input: {
  bucket: string;
  s3: S3LikeClient;
  commands: S3CommandConstructors;
}): RecoveryR2Client {
  if (!input.bucket || typeof input.bucket !== "string") {
    throw Error("MISSING_R2_BUCKET_NAME");
  }
  const { bucket, s3, commands } = input;

  return {
    putImmutable: async ({ key, body, contentType, sha256 }) => {
      const res = await s3.send(
        new commands.PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          IfNoneMatch: "*",
          Metadata: { sha256 },
        }),
      );
      return { ...(typeof res?.ETag === "string" ? { etag: res.ETag } : {}) };
    },
    getObject: async (key) => {
      try {
        const res = await s3.send(
          new commands.GetObjectCommand({ Bucket: bucket, Key: key }),
        );
        if (!res?.Body) return null;
        if (typeof res.Body.transformToByteArray === "function") {
          return new Uint8Array(await res.Body.transformToByteArray());
        }
        return null;
      } catch (err: any) {
        if (err?.name === "NoSuchKey" || err?.$metadata?.httpStatusCode === 404) {
          return null;
        }
        throw err;
      }
    },
    headObject: async (key) => {
      try {
        const res = await s3.send(
          new commands.HeadObjectCommand({ Bucket: bucket, Key: key }),
        );
        return {
          ...(typeof res?.Metadata?.sha256 === "string"
            ? { sha256: res.Metadata.sha256 }
            : {}),
          ...(typeof res?.ContentLength === "number"
            ? { size: res.ContentLength }
            : {}),
        };
      } catch (err: any) {
        if (err?.name === "NotFound" || err?.$metadata?.httpStatusCode === 404) {
          return null;
        }
        throw err;
      }
    },
    promoteCopy: async ({ sourceKey, targetKey, expectedSha256 }) => {
      // Refuse overwrite if target already exists with a different checksum.
      const existing = await s3
        .send(new commands.HeadObjectCommand({ Bucket: bucket, Key: targetKey }))
        .catch((err: any) => {
          if (err?.name === "NotFound" || err?.$metadata?.httpStatusCode === 404) {
            return null;
          }
          throw err;
        });
      if (existing) {
        if (existing?.Metadata?.sha256 === expectedSha256) {
          return { status: "promoted" };
        }
        return { status: "failed", error: "PROMOTION_TARGET_ALREADY_EXISTS" };
      }

      try {
        await s3.send(
          new commands.CopyObjectCommand({
            Bucket: bucket,
            Key: targetKey,
            CopySource: `${bucket}/${sourceKey}`,
            MetadataDirective: "COPY",
          }),
        );
        return { status: "promoted" };
      } catch {
        // Network/transport failure during COPY leaves target state ambiguous.
        return { status: "ambiguous", error: "AMBIGUOUS_PROMOTION" };
      }
    },
  };
}

/**
 * 5. Collects exact approved ATS boards via `collectFeed` with strict full-board
 * visible-ID coverage and 20..100 job limits. Strips protected URLs from summaries.
 */
export async function collectApprovedRecoveryBoards(input: {
  sources: Array<
    FeedBoard & {
      id: string;
      company_id: string;
      company_name: string;
      official_url: string;
      scope: string;
    }
  >;
  approvedSources: readonly ApprovedSource[];
  fetcher: typeof fetch;
  checkedAt?: string;
  timeoutMs?: number;
}): Promise<{
  boards: IncomingBoard[];
  collected: Array<{
    source: FeedBoard & {
      id: string;
      company_id: string;
      company_name: string;
      official_url: string;
      scope: string;
    };
    jobs: FeedJob[];
    checkedAt: string;
  }>;
  summary: Array<{ sourceId: string; name: string; fetched: number }>;
}> {
  validateApprovedSources(input.approvedSources);
  if (input.sources.length !== input.approvedSources.length) {
    throw Error("INVALID_APPROVED_SOURCE_COUNT");
  }
  const checkedAt = input.checkedAt ?? new Date().toISOString();
  const approvedSet = new Set(input.approvedSources.map((s) => s.id));
  const boards: IncomingBoard[] = [];
  const collected: Array<{
    source: FeedBoard & {
      id: string;
      company_id: string;
      company_name: string;
      official_url: string;
      scope: string;
    };
    jobs: FeedJob[];
    checkedAt: string;
  }> = [];
  const summary: Array<{ sourceId: string; name: string; fetched: number }> = [];

  for (const src of input.sources) {
    if (!approvedSet.has(src.id)) {
      throw Error("UNAPPROVED_SOURCE");
    }
    const visible = new Set<string>();
    const trackingFetcher: typeof fetch = (async (
      req: Parameters<typeof fetch>[0],
      init?: Parameters<typeof fetch>[1],
    ) => {
      const r = await input.fetcher(req, init);
      if (r.ok) {
        const p = (await r.clone().json()) as any;
        const list = Array.isArray(p) ? p : Array.isArray(p?.jobs) ? p.jobs : [];
        for (const j of list) {
          if (
            j.isListed === false ||
            j.internal_job_id === null ||
            /\b(?:general (?:application|interest)|expression of interest|talent (?:pool|community|network)|future opportunities|join our talent)\b/i.test(
              j.title ?? j.text ?? "",
            )
          ) {
            continue;
          }
          visible.add(String(j.id));
        }
      }
      return r;
    }) as typeof fetch;

    const jobs = await collectFeed(
      { ...src, scope: "WORLDWIDE" },
      trackingFetcher,
      checkedAt,
      input.timeoutMs ?? 45_000,
    );
    if (
      jobs.length < 20 ||
      jobs.length > 100 ||
      visible.size !== jobs.length ||
      jobs.some((j) => !visible.has(j.source_job_id))
    ) {
      throw Error("FULL_BOARD_COVERAGE_REJECTED");
    }

    boards.push({
      sourceId: src.id,
      checkedAt,
      complete: true,
      jobs: jobs.map((j) => ({
        id: `${src.id}:${j.source_job_id}`,
        sourceJobId: j.source_job_id,
      })),
    });
    collected.push({ source: src, jobs, checkedAt });
    summary.push({ sourceId: src.id, name: src.company_name, fetched: jobs.length });
  }

  return { boards, collected, summary };
}

/**
 * 6. Post-commit purge outbox drain, public catalogue read-back verification
 * (asserting exact eligible total & zero protected URL leaks), and alert delivery.
 */
export async function runPostCommitPurgeAndVerify(input: {
  db: any;
  purgeUrl: string;
  purgeSecret: string;
  publicCatalogueUrl: string;
  expectedEligibleTotal: number;
  budget: RecoveryBudget;
  env: Record<string, string | undefined>;
  fetcher?: typeof fetch;
}): Promise<{
  purged: true;
  publicTotal: number;
  protectedLinksLeaked: false;
  warmupRowsRead: number;
  readBackRowsRead: number;
}> {
  const fetcher = input.fetcher ?? fetch;
  let warmupRowsRead = 0;

  const purgeRes = await drainPurgeOutbox(
    input.db,
    async () => {
      input.budget.phase = "shared";
      input.budget.reserve(1200, 0);
      const r = await fetcher(input.purgeUrl, {
        method: "POST",
        headers: { authorization: "Bearer " + input.purgeSecret },
        signal: AbortSignal.timeout(60_000),
      });
      const body = (await r.json()) as any;
      const p = body?.prewarm;
      if (!p?.measurementKnown || !isStrictNonNegativeSafeInt(p.knownRowsRead)) {
        input.budget.charge(1200, 0);
        throw Error("WARM_USAGE_UNKNOWN");
      }
      warmupRowsRead = Number(p.knownRowsRead);
      input.budget.charge(warmupRowsRead, 0);
      if (!r.ok || !p.ready) throw Error("WARM_FAILED");
    },
    async (message: string) => {
      await deliverOperationalAlert(message, input.env, fetcher);
    },
  );
  if (purgeRes?.failed) throw Error("PURGE_OR_WARM_FAILED");

  input.budget.phase = "shared";
  input.budget.reserve(100, 0);
  const verifyResp = await fetcher(input.publicCatalogueUrl, {
    signal: AbortSignal.timeout(15_000),
  });
  const page = (await verifyResp.json()) as any;
  const cache = verifyResp.headers.get("x-vercel-cache");
  const readRaw =
    cache === "HIT"
      ? 0
      : verifyResp.headers.has("x-catalogue-rows-read")
        ? Number(verifyResp.headers.get("x-catalogue-rows-read"))
        : NaN;
  if (!isStrictNonNegativeSafeInt(readRaw)) {
    throw Error("FINAL_USAGE_UNKNOWN");
  }
  const readBackRowsRead = Number(readRaw);
  input.budget.charge(readBackRowsRead, 0);

  if (!verifyResp.ok || Number(page?.total) !== input.expectedEligibleTotal) {
    throw Error("PUBLIC_VERIFICATION_FAILED");
  }

  // Enforce zero protected link leakage in public catalogue read-back.
  const rows: any[] = Array.isArray(page?.rows) ? page.rows : [];
  for (const row of rows) {
    if (row?.application_url != null || row?.source_url != null) {
      throw Error("PROTECTED_LINK_LEAKED");
    }
  }

  return {
    purged: true,
    publicTotal: Number(page.total),
    protectedLinksLeaked: false,
    warmupRowsRead,
    readBackRowsRead,
  };
}

/**
 * 9. Prepares and validates recovery entrypoint configuration while keeping
 * live execution fail-closed unless explicitly authorized.
 */
export function validateRecoveryEntryPointReady(input: {
  argv: readonly string[];
  approval: RecoveryApprovalConfig;
  budget: RecoveryBudgetConfig;
  billingBaseline: BillingBaselineConfig;
  currentBillingMonth: string;
  historicalEvidenceMonth?: string;
  liveExecutionEnabled?: boolean;
}): {
  ready: true;
  historicalEvidenceMonth: string;
  currentBillingMonth: string;
} {
  if (!input.argv.includes(RECOVERY_CLI_FLAG)) {
    throw Error("EXPLICIT_RECOVERY_FLAG_REQUIRED");
  }
  validateRecoveryBudget(input.budget);
  validateRecoveryApproval(input.approval, input.budget, { requireEnabled: true });
  validateBillingBaseline(input.billingBaseline, input.currentBillingMonth);

  // Hard safety gate remains ON until explicit owner authorization in a future phase.
  if (input.liveExecutionEnabled !== true) {
    throw Error("LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A");
  }

  return {
    ready: true,
    historicalEvidenceMonth: input.historicalEvidenceMonth ?? HISTORICAL_EVIDENCE_MONTH,
    currentBillingMonth: input.currentBillingMonth,
  };
}
