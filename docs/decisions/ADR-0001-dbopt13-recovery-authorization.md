# ADR-0001: DBOPT-13 Safe Recovery Authorization & Atomic Control Transitions

- **Status:** Proposed (Reconstructed Phase R3F, 2026-12-28 — NOT applied live)
- **Date:** 2026-12-28
- **Branch / Commit:** `recovery/post-688a58b`
- **Related IDs:** `DBOPT-13`, `DB-04`, `JOB-04`, `SEC-04`

## Context
The December 4, 2026 Day 1 manual import (`day1-2026-12-04T09-38-58-963Z`) aborted with rollback verified and an incomplete usage ledger (`day1-2026-12-04T09-38-58-963Z-database`, 3,683 recorded reads; Day 1 lower bound 4,694 reads). Recovering safely requires preventing accidental reuse of approvals, overwriting prior abort evidence, or running unauthorized recovery operations.

## Decision
1. Keep recovery authorization **disabled by default** in `catalogue/day1-recovery-approval.json`, referencing `catalogue/day1-recovery-budget.json` as the single budget source while keeping original `catalogue/day1-approval.json` untouched.
2. Require a distinct CLI flag (`--execute-approved-day1-recovery`) separate from the ordinary Day 1 flag.
3. Archive the prior aborted control row into an append-only table (`catalogue_day1_control_archive` with `UNIQUE` constraints and `BEFORE UPDATE`/`DELETE` triggers) and perform a guarded compare-and-swap update inside a single `BEGIN IMMEDIATE` transaction keeping `kill_switch = 1`.
4. Read usage evidence via a single consistent snapshot RPC (`get_catalogue_usage_evidence`, migration `202612120001`) and separate least-privilege `NOLOGIN NOINHERIT` roles (migration `202612120002`).

## Alternatives Considered
1. **Overwrite original `catalogue/day1-approval.json`:** Rejected — destroys historical audit trail.
2. **Reuse `service_role` everywhere:** Preserved for compatibility, while adding narrower `NOLOGIN NOINHERIT` roles (`catalogue_usage_reader`, `catalogue_usage_recorder`, `catalogue_usage_alert_acker`) for future scoped JWT/RPC adoption.

## Consequences
- **Positive:** Zero chance of accidental replay or silent overwriting of Dec 4 abort evidence; fail-closed validation at every boundary.
- **Negative / Trade-offs:** Custom-role JWT issuance still requires separate Supabase Auth/authenticator verification before live adoption.
- **Cost & Quota Impact:** Zero live reads/writes until explicitly authorized.
- **Security & Privacy Impact:** No direct table access for `anon`, `authenticated`, or custom roles; explicit `search_path = public, pg_temp`.
- **Rollback Plan:** Revert the Phase R3F commit on `recovery/post-688a58b`; neither migration has been applied live.

## Verification Plan
- **Local isolated tests:** `tests/dbopt13RecoveryAuth.test.ts` (SQLite atomic transition/triggers + PGlite RPC & role isolation).
- **Hosted staging / prod:** Pending owner approval of Option C1 vs. C2 and live migration verification.
