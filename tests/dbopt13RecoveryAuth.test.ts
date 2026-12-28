import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  EXPECTED_PRIOR_RUN_ID,
  HISTORICAL_PARTIAL_READS,
  HISTORICAL_PARTIAL_REQUEST_ID,
  RECOVERY_CLI_FLAG,
  executeAtomicRecoveryTransition,
  parseRecoveryCliArgs,
  runBoundedRecoveryPreflight,
  validateRecoveryApproval,
  validateRecoveryUsageEvidence,
  type RecoveryApprovalConfig,
  type RecoveryBudgetConfig,
  type UsageEvidenceSnapshot,
} from "../supabase/functions/_shared/day1RecoveryControl.js";

const loadJson = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const defaultApproval = () =>
  loadJson("catalogue/day1-recovery-approval.json") as RecoveryApprovalConfig;
const defaultBudget = () =>
  loadJson("catalogue/day1-recovery-budget.json") as RecoveryBudgetConfig;

const validEvidence = (overrides: Partial<UsageEvidenceSnapshot> = {}): UsageEvidenceSnapshot => ({
  month: "2026-12",
  rowsRead: 8581,
  cap: 500_000_000,
  incomplete: true,
  partialEventCount: 1,
  partialEvents: [
    {
      requestId: HISTORICAL_PARTIAL_REQUEST_ID,
      action: "day1_manual",
      rowsRead: HISTORICAL_PARTIAL_READS,
      at: "2026-12-04T09:50:00Z",
    },
  ],
  truncated: false,
  ...overrides,
});

function createControlDb(
  prior: { run_id?: string; status?: string; kill_switch?: number } = {},
) {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE catalogue_day1_control(
      id INTEGER PRIMARY KEY CHECK(id=1),
      kill_switch INTEGER NOT NULL,
      run_id TEXT NOT NULL,
      allowed_ids TEXT NOT NULL,
      status TEXT NOT NULL,
      log_json TEXT NOT NULL
    );
  `);
  db.prepare(
    "INSERT INTO catalogue_day1_control(id,kill_switch,run_id,allowed_ids,status,log_json) VALUES(1,?,?,?,?,?)",
  ).run(
    prior.kill_switch ?? 1,
    prior.run_id ?? EXPECTED_PRIOR_RUN_ID,
    "[]",
    prior.status ?? "aborted",
    JSON.stringify({ aborted: true }),
  );
  return db;
}

describe("DBOPT-13 disabled recovery authorization & CLI guard", () => {
  it("preserves original day1-approval.json and defaults recovery approval to disabled", () => {
    const orig = loadJson("catalogue/day1-approval.json");
    expect(orig.firstImportReadCeiling).toBe(13000);
    expect(orig.firstImportWriteCeiling).toBe(32500);
    const approval = defaultApproval();
    const budget = defaultBudget();
    expect(approval.authorizationEnabled).toBe(false);
    expect(approval.authorizationId).toBe("");
    expect(approval.recoveryRunId).toBe("");
    expect(() => validateRecoveryApproval(approval, budget)).not.toThrow();
    expect(() =>
      validateRecoveryApproval(approval, budget, { requireEnabled: true }),
    ).toThrow("RECOVERY_AUTHORIZATION_DISABLED");
  });

  it("ordinary Day 1 flag NEVER authorizes recovery execution", () => {
    expect(parseRecoveryCliArgs(["--execute-approved-day1"])).toEqual({
      isRecoveryExecution: false,
      isOrdinaryDay1Execution: true,
    });
    expect(parseRecoveryCliArgs([RECOVERY_CLI_FLAG])).toEqual({
      isRecoveryExecution: true,
      isOrdinaryDay1Execution: false,
    });
  });

  it("rejects missing auth ID, wrong prior run/status/kill-switch, unexpected/duplicate sources, and changed budgets", () => {
    const budget = defaultBudget();
    const enabledBase: RecoveryApprovalConfig = {
      ...defaultApproval(),
      authorizationEnabled: true,
      authorizationId: "auth-20261228-test-001",
      recoveryRunId: "day1-recovery-20261228-001",
    };

    expect(() =>
      validateRecoveryApproval(
        { ...enabledBase, authorizationId: "" },
        budget,
        { requireEnabled: true },
      ),
    ).toThrow("MISSING_AUTHORIZATION_ID");

    expect(() =>
      validateRecoveryApproval(
        { ...enabledBase, expectedPriorRunId: "wrong-run-id" },
        budget,
        { requireEnabled: true },
      ),
    ).toThrow("WRONG_EXPECTED_PRIOR_RUN_ID");

    expect(() =>
      validateRecoveryApproval(
        { ...enabledBase, expectedPriorStatus: "running" },
        budget,
        { requireEnabled: true },
      ),
    ).toThrow("WRONG_EXPECTED_PRIOR_STATUS");

    expect(() =>
      validateRecoveryApproval(
        { ...enabledBase, expectedPriorKillSwitch: 0 },
        budget,
        { requireEnabled: true },
      ),
    ).toThrow("KILL_SWITCH_MUST_BE_ENABLED");

    expect(() =>
      validateRecoveryApproval(
        {
          ...enabledBase,
          approvedSources: [
            enabledBase.approvedSources[0]!,
            enabledBase.approvedSources[0]!,
            enabledBase.approvedSources[2]!,
          ],
        },
        budget,
        { requireEnabled: true },
      ),
    ).toThrow("DUPLICATE_APPROVED_SOURCE");

    expect(() =>
      validateRecoveryApproval(
        {
          ...enabledBase,
          approvedSources: [
            ...enabledBase.approvedSources,
            { id: "extra-id", name: "Extra", provider: "LEVER" },
          ],
        },
        budget,
        { requireEnabled: true },
      ),
    ).toThrow("INVALID_APPROVED_SOURCE_COUNT");

    const tamperedBudget = defaultBudget();
    tamperedBudget.runnerSubtotal.reads = 99999;
    expect(() =>
      validateRecoveryApproval(enabledBase, tamperedBudget, {
        requireEnabled: true,
      }),
    ).toThrow("RUNNER_SUBTOTAL_MISMATCH");

    const tamperedReserve = defaultBudget();
    tamperedReserve.shared.emergencyReserveReads = 0;
    tamperedReserve.shared.ordinaryAvailableReads = 2000;
    expect(() =>
      validateRecoveryApproval(enabledBase, tamperedReserve, {
        requireEnabled: true,
      }),
    ).toThrow("INVALID_EMERGENCY_RESERVE_SPLIT");
  });
});

describe("DBOPT-13 append-only archive & atomic BEGIN IMMEDIATE transition", () => {
  const enabledApproval = (
    authId = "auth-20261228-0001",
    runId = "day1-rec-20261228-0001",
  ): RecoveryApprovalConfig => ({
    ...defaultApproval(),
    authorizationEnabled: true,
    authorizationId: authId,
    recoveryRunId: runId,
  });

  it("archives prior aborted state atomically, keeps kill_switch=1, and blocks archive UPDATE/DELETE", () => {
    const db = createControlDb();
    const res = executeAtomicRecoveryTransition(db, {
      approval: enabledApproval(),
      budget: defaultBudget(),
      transitionedAt: "2026-12-28T13:00:00Z",
    });
    expect(res.archived).toBe(true);

    const ctrl = db.prepare("SELECT * FROM catalogue_day1_control WHERE id=1").get() as any;
    expect(ctrl.status).toBe("recovery_prepared");
    expect(ctrl.kill_switch).toBe(1);
    expect(ctrl.run_id).toBe("day1-rec-20261228-0001");

    const arch = db.prepare("SELECT * FROM catalogue_day1_control_archive").all() as any[];
    expect(arch).toHaveLength(1);
    expect(arch[0].prior_run_id).toBe(EXPECTED_PRIOR_RUN_ID);
    expect(arch[0].prior_kill_switch).toBe(1);
    expect(arch[0].prior_status).toBe("aborted");

    // Append-only triggers block UPDATE & DELETE.
    expect(() =>
      db.exec("UPDATE catalogue_day1_control_archive SET prior_status='other'"),
    ).toThrow("CONTROL_ARCHIVE_APPEND_ONLY");
    expect(() =>
      db.exec("DELETE FROM catalogue_day1_control_archive"),
    ).toThrow("CONTROL_ARCHIVE_APPEND_ONLY");

    // Reused authorization / second transition MUST fail without mutating state.
    expect(() =>
      executeAtomicRecoveryTransition(db, {
        approval: enabledApproval("auth-20261228-0002", "day1-rec-20261228-0002"),
        budget: defaultBudget(),
      }),
    ).toThrow("PRIOR_RUN_ID_MISMATCH");
  });

  it("rolls back cleanly when prior control state is invalid (no partial archive)", () => {
    const db = createControlDb({ status: "running", kill_switch: 0 });
    expect(() =>
      executeAtomicRecoveryTransition(db, {
        approval: enabledApproval(),
        budget: defaultBudget(),
      }),
    ).toThrow("PRIOR_STATUS_NOT_ABORTED");
    const arch = db.prepare("SELECT count(*) AS n FROM catalogue_day1_control_archive").get() as any;
    expect(arch.n).toBe(0);
  });

  it("enforces bounded read-only preflight and rejects writes, unknown counters, and bad evidence", () => {
    const approval = defaultApproval();
    expect(() =>
      runBoundedRecoveryPreflight({
        rowsRead: 815,
        rowsWritten: 0,
        measurementKnown: true,
        priorControl: { run_id: EXPECTED_PRIOR_RUN_ID, status: "aborted", kill_switch: 1 },
        sources: approval.approvedSources,
        usageEvidence: validEvidence(),
        expectedMonth: "2026-12",
      }),
    ).not.toThrow();

    expect(() =>
      runBoundedRecoveryPreflight({
        rowsRead: 10,
        rowsWritten: 1,
        measurementKnown: true,
        priorControl: { run_id: EXPECTED_PRIOR_RUN_ID, status: "aborted", kill_switch: 1 },
        sources: approval.approvedSources,
        usageEvidence: validEvidence(),
        expectedMonth: "2026-12",
      }),
    ).toThrow("PREFLIGHT_WRITES_FORBIDDEN");

    expect(() =>
      runBoundedRecoveryPreflight({
        rowsRead: 10,
        rowsWritten: 0,
        measurementKnown: false,
        priorControl: { run_id: EXPECTED_PRIOR_RUN_ID, status: "aborted", kill_switch: 1 },
        sources: approval.approvedSources,
        usageEvidence: validEvidence(),
        expectedMonth: "2026-12",
      }),
    ).toThrow("PREFLIGHT_USAGE_UNKNOWN");
  });

  it("validates usage evidence and rejects truncated, duplicate, unexpected, or inconsistent evidence", () => {
    expect(validateRecoveryUsageEvidence(validEvidence(), "2026-12").ok).toBe(true);
    expect(() =>
      validateRecoveryUsageEvidence(validEvidence({ truncated: true }), "2026-12"),
    ).toThrow("USAGE_EVIDENCE_TRUNCATED");
    expect(() =>
      validateRecoveryUsageEvidence(
        validEvidence({
          partialEventCount: 2,
          partialEvents: [
            validEvidence().partialEvents[0]!,
            validEvidence().partialEvents[0]!,
          ],
        }),
        "2026-12",
      ),
    ).toThrow("DUPLICATE_USAGE_EVIDENCE_ID");
    expect(() =>
      validateRecoveryUsageEvidence(
        validEvidence({
          partialEventCount: 2,
          partialEvents: [
            validEvidence().partialEvents[0]!,
            { requestId: "unexpected-partial-99", action: "jobs", rowsRead: 5, at: "2026-12-05T00:00:00Z" },
          ],
        }),
        "2026-12",
      ),
    ).toThrow("UNEXPECTED_PARTIAL_USAGE_EVENT");
    expect(() =>
      validateRecoveryUsageEvidence(
        validEvidence({ rowsRead: 125_000_000 }),
        "2026-12",
      ),
    ).toThrow("MONTHLY_PLANNING_CEILING_EXCEEDED");
  });
});

describe("DBOPT-13 usage evidence RPC & least-privilege roles (PGlite)", () => {
  const db = new PGlite();

  beforeAll(async () => {
    await db.exec(
      "create role anon; create role authenticated; create role service_role bypassrls;",
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612030001_catalogue_usage_ledger.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612110001_usage_action_digits.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612120001_usage_evidence_rpc.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612120002_usage_least_privilege_roles.sql",
        "utf8",
      ),
    );
    await db.query(
      "select public.record_catalogue_usage($1,$2,$3,$4,$5,$6,$7)",
      [
        HISTORICAL_PARTIAL_REQUEST_ID,
        "2026-12-04T09:50:00Z",
        "day1_manual",
        HISTORICAL_PARTIAL_READS,
        true,
        0,
        500_000_000,
      ],
    );
    await db.query(
      "select public.record_catalogue_usage($1,$2,$3,$4,$5,$6,$7)",
      [
        "dec-complete-0001",
        "2026-12-04T10:00:00Z",
        "jobs",
        4898,
        false,
        0,
        500_000_000,
      ],
    );
  }, 30000);

  afterAll(() => db.close());

  it("returns consistent usage evidence snapshot and passes validateRecoveryUsageEvidence", async () => {
    await db.exec("set role catalogue_usage_reader");
    const res = await db.query<any>(
      "select public.get_catalogue_usage_evidence('2026-12', 0, 500000000, 20) as ev",
    );
    await db.exec("reset role");
    const ev = res.rows[0].ev as UsageEvidenceSnapshot;
    expect(ev.month).toBe("2026-12");
    expect(ev.rowsRead).toBe(8581);
    expect(ev.incomplete).toBe(true);
    expect(ev.partialEventCount).toBe(1);
    expect(ev.truncated).toBe(false);
    expect(validateRecoveryUsageEvidence(ev, "2026-12").ok).toBe(true);
  });

  it("enforces least-privilege NOLOGIN NOINHERIT roles and denies anon/authenticated/direct table access", async () => {
    const roles = await db.query<any>(
      "select rolname, rolcanlogin, rolinherit from pg_roles where rolname in ('catalogue_usage_reader','catalogue_usage_recorder','catalogue_usage_alert_acker') order by rolname",
    );
    expect(roles.rows).toEqual([
      { rolname: "catalogue_usage_alert_acker", rolcanlogin: false, rolinherit: false },
      { rolname: "catalogue_usage_reader", rolcanlogin: false, rolinherit: false },
      { rolname: "catalogue_usage_recorder", rolcanlogin: false, rolinherit: false },
    ]);

    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await expect(
        db.query("select public.get_catalogue_usage_evidence('2026-12',0,500000000,20)"),
      ).rejects.toThrow();
      await expect(
        db.query("select * from public.catalogue_usage_events"),
      ).rejects.toThrow();
      await db.exec("reset role");
    }

    // Reader CANNOT record usage, ack alerts, or read tables directly.
    await db.exec("set role catalogue_usage_reader");
    await expect(
      db.query("select * from public.catalogue_usage_events"),
    ).rejects.toThrow();
    await expect(
      db.query("select public.record_catalogue_usage('bad-role-0001','2026-12-05T00:00:00Z','jobs',1,false,0,1000)"),
    ).rejects.toThrow();
    await expect(
      db.query("select public.ack_catalogue_usage_alert('2026-12',0::smallint)"),
    ).rejects.toThrow();
    await db.exec("reset role");

    // Recorder CAN record usage, CANNOT read evidence or ack alerts.
    await db.exec("set role catalogue_usage_recorder");
    await expect(
      db.query("select public.get_catalogue_usage_evidence('2026-12',0,500000000,20)"),
    ).rejects.toThrow();
    await expect(
      db.query("select public.record_catalogue_usage('rec-role-0001','2026-12-05T00:00:00Z','day1_manual',1,false,0,500000000)"),
    ).resolves.toBeDefined();
    await db.exec("reset role");

    // Alert acker CAN ack alerts, CANNOT read evidence or record usage.
    await db.exec("set role catalogue_usage_alert_acker");
    await expect(
      db.query("select public.ack_catalogue_usage_alert('2026-12',0::smallint)"),
    ).resolves.toBeDefined();
    await expect(
      db.query("select public.get_catalogue_usage_evidence('2026-12',0,500000000,20)"),
    ).rejects.toThrow();
    await db.exec("reset role");
  });
});
