# RECOVERY-PLAN.md — Reconstruction Backlog & Day 1 Recovery Options

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** Dependency-ordered plan to reconstruct missing post-`688a58b` work on `recovery/post-688a58b`. **No application code is implemented during Phase R2.**

## 1. Day 1 Recovery History & Proposed Options (DO NOT EXECUTE)

December 4, 2026 manual import covered ONLY:
- **Meesho** (Lever): 60 jobs fetched
- **InMobi** (Greenhouse): 64 jobs fetched
- **Sarvam AI** (Ashby): 47 jobs fetched

Abort reason: a database request failed without usable usage counters. Rollback was historically verified (last confirmed public eligible total: **21**, historical, not live). Usage ledger remains **incomplete** (lower bound measured: **4,694 reads / 4,246 writes**).

Proposed recovery ceiling (proposal only, NOT authorized to run):
- **25,000 reads** (including preflight)
- **28,500 writes**

Historical recovery options (documented for future owner decision — do NOT execute):
- **Option C1 (December recovery):** Reconcile missing Dec 4 provider usage within December's allowance, complete Day 1 bounded retry under approved cumulative ceiling (25k R / 28.5k W) only after DBOPT-05/09–13 safeguards exist.
- **Option C2 (January recovery):** Wait for monthly Turso counter reset in January, keep kill switch ON through December, and execute Day 1 under a fresh month's accounted ceiling after DBOPT safeguards are verified.
- **December public-browse exception policy:** Disabled and time-limited emergency policy — **not** a permanent bypass.

## 2. Dependency-Ordered Reconstruction Backlog

### Stage A — Database Optimization & Usage Safety (Missing Specs)
1. **`DBOPT-05` — Bounded transactional batching:**
   - Maximum **25 statements per batch**, maximum **1 MB batch payload**.
   - Per-statement counters and upfront budget reservations: **1,200 reads / 4,000 writes** per bounded batch.
2. **`DBOPT-06` — Incremental pipeline simulation & fault testing:**
   - Local fault-injection tests covering partial failures, null counters, rollback verification, and missed-check closure rules (2 consecutive complete checks required).
3. **`DBOPT-09 / 10 / 11` — Usage accounting & unknown-counter recovery safety:**
   - Reject null/missing counters, record settled usage safely, preserve incomplete ledger state without silent reset.
4. **`DBOPT-12` — Action-name digit support & revised recovery budgets:**
   - Reconstruct migration `202612110001_usage_action_digits.sql` (verify live Supabase migration state first).
5. **`DBOPT-13` — Append-only recovery authorization & atomic control transitions:**
   - Reconstruct migrations `202612120001_usage_evidence_rpc.sql` and `202612120002_usage_least_privilege_roles.sql` (verify live state first).
6. **`DBOPT-08` — Origin authentication, canonical cache keys & circuit breaker:**
   - Remove direct-origin bypass, enforce canonical cache keys, bounded rate limiting, and usage circuit breaker **before** cache hits.

### Stage B — Edge Runtime & Sharded R2 Fallback
7. **Portable `Request`/`Response` API cores:** Refactor shared catalogue/assistant handlers so Vercel adapters and Cloudflare Workers run the exact same core.
8. **Sharded V2 R2 fallback catalogue:** Separate listing, detail, company, lookup, and search shards; versioned snapshots with checksum verification; streaming decompression & bounded memory; emergency limited browsing mode; zero protected-link leakage.
9. **Cloudflare Worker (`wrangler.jsonc` + Static Assets):** Worker-first routing, trusted CF client IP, HMAC-signed cursors with stable server-only signing secrets, freshness-bounded caching, Zipora-safe naming/isolation.

### Stage C — Lightweight Edge MCP & Security Hardening
10. **Internal catalogue dispatch:** Replace Worker self-fetch with in-process dispatch; remove unnecessary direct Turso credentials from remote MCP.
11. **Lightweight discovery/OAuth + dependency-free edge MCP protocol:** Keep `@modelcontextprotocol/server` for Node/stdio compatibility; preserve 4 tools (`careerradar_status`, `search_jobs`, `get_job`, `get_company`), OAuth 2.1, PKCE, revocation, and empty search argument support.
12. **Edge input & abuse hardening:** IPv4 & IPv6 `/64` normalization, bounded rate-limit storage with expiry-first cleanup (fail closed, never reset active counters), streaming body limits (64 KiB MCP / 16 KiB OAuth), strict UTF-8/JSON/argument validation, reject batch requests.

### Stage D — Hosted Staging Acceptance & Pre-Launch
13. **Hosted staging acceptance:** Verify genuinely cold healthy MCP cache miss, cold emergency R2 job-detail request, live Supabase OAuth/migrations, real external AI client tests (`MCP-03`), and shared Cloudflare quota headroom.
14. **Dependency advisories & governance:** Review 6 `npm audit` advisories safely (no blind `--force`), decide repo visibility vs. free-tier `main` branch protection.
15. **Frontend acceptance (`FE-03`), payments approval, and SEO/AI discovery** (post-recovery).

## 3. Open Questions Requiring Owner Input

1. Do you have any additional ChatGPT engineering reports with exact schemas/signatures for `DBOPT-05`, `DBOPT-12`, `DBOPT-13`, or V2 R2 shard layouts?
2. Should we keep the repo **public** (to enable free-tier `main` branch protection) or switch to **private** (accepting no free-tier branch protection)?
3. Do you authorize read-only inspection of the existing Cloudflare staging deployment later (without modifying it or Zipora), or should we reconstruct purely from specs?
4. When recovering Day 1 later, do you prefer Option C1 (reconcile in current month) or Option C2 (fresh month reset)?
5. What payment provider and final pricing policy do you want after MCP and frontend acceptance?

## 4. Phase R4C Synchronization (2026-12-28)

- **Stage A (DBOPT-05/06/08/09–13):** Implemented and locally verified (isolated mocks/PGlite). Migrations `202612110001`, `202612120001`, `202612120002` NOT applied live.
- **Stage B (R4A / R4B / R4C):** Completed at implementation and local verification level:
  - Portable `Request`/`Response` core (`server/catalogueGatewayCore.ts`) shared by **both** Cloudflare Worker (`server/cloudflareWorker.ts`) and Vercel Node adapter (`server/catalogueProxy.ts`).
  - Sharded V2 private R2 fallback (`server/catalogueFallbackV2.ts`) wired directly into `server/cloudflareWorker.ts` via `adaptCloudflareR2Bucket()` and `CATALOGUE_FALLBACK_CURSOR_SECRET`.
  - Portable operational API adapters (`server/catalogueOpsCore.ts`) wired for `/api/catalogue-usage`, `/api/catalogue-alerts`, and `/api/catalogue-purge`.
- **Stage C (Phase R5A & R5B Complete Locally; R5C Hosted Staging Next):**
  - **R5A completed (local):** Lightweight zero-SDK discovery (`src/mcp/discovery.ts`), OAuth 2.1 + PKCE S256 router (`src/mcp/oauthRouter.ts`), 64 KiB MCP / 16 KiB OAuth streaming body limits (`src/mcp/bodyLimit.ts`), JSON-RPC 2.0 validation & single-flight lazy protocol gate (`server/assistantProtocol.ts`), and decoupled `catalogueUsageConstants.ts`.
  - **R5B completed (local):** Dependency-free edge MCP protocol (`src/mcp/edgeErrors.ts`, `src/mcp/edgeProtocol.ts`, `server/assistantEdgeProtocol.ts`), SSRF-proof `internalCatalogueDispatch.ts` wired directly into `cloudflareWorker.ts` (zero self-fetch, zero SDK/zod), conditional immutable R2 shard writes (`onlyIf: { etagDoesNotMatch: "*" }`), and `CAREERRADAR_REQUIRE_USAGE_EVIDENCE` Worker env flag.
  - **Next (R5C — preflight locally closed; hosted deploy BLOCKED on Cloudflare credentials):** Authorized hosted staging verification on `careerradar-staging` (cold healthy MCP search miss + cold emergency R2 job-detail CPU probes). Requires `CLOUDFLARE_API_TOKEN` scoped to account `ac58e1f864ad3f38f9b2ff72627caff4` without touching Zipora.
- **Mandatory prerequisites before R6 live recovery (NOT optional):**
  1. Wire `executeAtomicRecoveryTransition` into `scripts/day1-manual.mts`.
  2. Integrate bounded read-only preflight (2,000 R / 0 W) and recovery authorization validation.
  3. Verify publication boundaries, ambiguous commit handling, and post-commit `committed_incomplete` semantics in runner.
  4. Review and verify live Supabase migration state for `202612110001`, `202612120001`, `202612120002`.
  5. Reconcile incomplete December usage evidence ledger and get explicit owner selection of Option C1 vs C2.

## 5. Automatic Job Collection & Source Discovery Roadmap (Post-R6 Milestone — NOT Implemented)

Clarified by owner during R5C (2026-12-28): **CareerRadar must NOT permanently collect jobs from only the initial three Day 1 companies.** Meesho (Lever), InMobi (Greenhouse), and Sarvam AI (Ashby) are controlled recovery/testing sources only.

Historical archive figures requiring validation (**NOT** current active inventory):
- **272,227** archived jobs
- **20,513** company records
- **15,142** source records

Planned post-R6 milestone scope (requires separate owner approval before implementation or live execution):
1. Validate and reuse surviving historical employer source records.
2. Automatic collection from all approved, enabled employer sources.
3. Automatic discovery of additional companies and employer career pages.
4. Automatic detection of supported recruitment platforms (plus additional permitted platforms).
5. Source validation, deduplication, and controlled source registration.
6. Incremental collection, two-consecutive-complete-miss closed-job detection, and 72-hour expired-job visibility enforcement.
7. Source health monitoring and budget-aware collection scheduling (no arbitrary frequencies or expanded catalogue caps without owner approval).

## 6. Phase R6A — Live Recovery Preparation Plan (2026-12-29, NOT Executed)

> **NO live database reads, mutations, migrations, collection runs, schedule changes, or production deployments were executed in R6A.** All items below require explicit owner approval before execution.

### 6.1 Runner Wiring & Local Verification
- Extracted `supabase/functions/_shared/day1RecoveryRunner.ts` (`runDay1RecoveryFlow`) wiring `executeAtomicRecoveryTransition`, `runBoundedRecoveryPreflight`, `validateRecoveryApproval`, `validateRecoveryBudget`, and `validateRecoveryUsageEvidence`.
- Wired `scripts/day1-manual.mts` to parse `--execute-approved-day1-recovery` via `parseRecoveryCliArgs` and validate `catalogue/day1-recovery-approval.json` + `catalogue/day1-recovery-budget.json` **before** calling `loadEnvFile` or opening any DB connection. Fails closed by default (`authorizationEnabled: false`).
- Preserved historical `catalogue/day1-approval.json` untouched; `kill_switch` stays `1`, schedules OFF, `day2Approved: false`.
- **Hosted vs Local Scale Distinction:** R5C-OPT hosted Cloudflare CPU acceptance (`<= 9 ms`) used **171 synthetic jobs** (`r5c-staging/`). **5,000-job verification remains local only.**

### 6.2 Proposed Supabase Migration Order & Verification SQL (DO NOT APPLY YET)
Strict chronological order (all additive, `SECURITY DEFINER SET search_path = public, pg_temp`, `REVOKE ALL FROM PUBLIC, anon, authenticated`):
1. `supabase/migrations/202612110001_usage_action_digits.sql`
   - Widens `record_catalogue_usage` `p_action` regex to `^[a-z0-9_/-]{1,80}$` (accepts `day1_manual`).
   - Preserves signature, `FOR UPDATE` locking, `USAGE_ID_CONFLICT`, 1-month pruning, and `service_role`-only execute.
   - Note: `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role` — run **before** `202612120002` so custom role grants are clean.
2. `supabase/migrations/202612120001_usage_evidence_rpc.sql`
   - Adds `STABLE` read-only `get_catalogue_usage_evidence(p_month, p_baseline, p_cap, p_limit DEFAULT 20)` bounded to `p_limit` `1..50` with `truncated` flag.
   - Review note: malformed `p_month` returns `{"month": null, "rowsRead": null, ...}` rather than raising; TypeScript validators (`validateRecoveryUsageEvidence` and `CatalogueUsageCircuitBreaker`) reject `null` / mismatched month fail-closed.
   - Future index suggestion (not applied): partial index on `catalogue_usage_events(month, at, request_id) WHERE partial = true`.
3. `supabase/migrations/202612120002_usage_least_privilege_roles.sql`
   - Creates idempotent `NOLOGIN NOINHERIT` roles (`catalogue_usage_reader`, `catalogue_usage_recorder`, `catalogue_usage_alert_acker`), revokes direct table access, grants function-level `EXECUTE` per role + `service_role`.
   - Prerequisite verified: `ack_catalogue_usage_alert(text, smallint)` already exists in `202612030001_catalogue_usage_ledger.sql`.
   - Custom-role JWT issuance is NOT enabled or claimed production-ready yet; keep `service_role` server-only until Auth/PostgREST verification.
- Preserves existing auth, candidate profiles, resumes, and 3-free-unlock entitlement tables completely untouched.
- Post-migration read-only verification SQL (requires owner approval to run on live Supabase):
  - Check applied rows in `supabase_migrations.schema_migrations`.
  - Check `pg_proc.prosecdef`, `proconfig` (`search_path`), and `has_function_privilege('anon'|'authenticated'|'service_role', ..., 'EXECUTE')` for all three RPCs.
  - Check `pg_roles` for the three `NOLOGIN NOINHERIT` roles and `has_table_privilege` = `false` on all `catalogue_usage_*` tables.
  - Confirm `SELECT * FROM public.get_catalogue_usage_evidence('2026-12', 0, 125000000, 50)` returns `incomplete` and partial events accurately without mutating any row.

### 6.3 Surviving Usage Evidence & Bounded Read-Only Turso Inspection Plan
**Historical December evidence (NOT live provider measurements):**
- Confirmed ledger lower bound: `46` events, `8,581` recorded reads (`3` Day 1 events: `815`, `3,683`, `196` = `4,694` reads lower bound).
- Partial event ID: `day1-2026-12-04T09-38-58-963Z-database` (`3,683` reads; `incomplete: true`).
- Unknown: exact missing provider-side reads/writes from aborted Dec 4 attempt and December dashboard/ledger overlap.
- **Do NOT assume January 1 reset has already occurred** (current UTC date is `2026-12-29`; ~3 days before `2027-01-01`).

**Proposed bounded read-only Turso inspection (verified against `catalogue/schema.sql` via `EXPLAIN QUERY PLAN`; hard stop: 2,000 reads / 0 writes):**
- R6B-INSPECT live Turso status (`2026-12-29T05:16Z`): **COMPLETED (`162 / 2,000` reads, `0` writes)** using verified `a="ro"` database-specific token (`db_id: 01a20e88-d001-7ec4-8ca6-cea77c34cf5a`, `libsql://careerradar-preetham2819.aws-ap-south-1.turso.io`, expires `2027-01-05T05:15:05Z`). Earlier `a="rw"` token was rejected before any query.
  - Live `catalogue_day1_control` (`Q1` + `Q5`, 2 R): `id=1`, `kill_switch=1` (ON), `run_id="day1-2026-12-04T09-38-58-963Z"`, `status="aborted"`, `committed=0`, `rolledBack=1`, `scheduleInstalled=0`, `day2Approved=0`, `errors=["UNKNOWN_USAGE_HARD_STOP"]`.
  - Live schema (`Q2`, 139 R): `catalogue_day1_control_archive` = **NOT present** (created safely by `executeAtomicRecoveryTransition` in R6B); `public_jobs` & `public_catalogue_state` = **present**.
  - Live `catalogue_meta` (`Q3`, 14 R): `public_origin="production"`, `public_generation="93573a7c-0a9f-452e-8d89-a30e6f28ec68"`, `import_state="ready"`, `public_set_count="490"`, `worker_last_run` = `2026-11-25T10:40:05.498Z` (automatic worker stopped since Nov 25), `catalogue_setup_run.sha256` = `9112b9e2...` (matches R2 archive verification).
  - Live 3 approved sources (`Q4`, 6 R, zero protected URLs read): Meesho (`LEVER`, `meesho`, `enabled=1`, `snapshot_count=48`), InMobi (`GREENHOUSE`, `inmobi`, `enabled=1`, `snapshot_count=67`), Sarvam AI (`ASHBY`, `sarvam`, `enabled=1`, `snapshot_count=39`); all `last_error=null`, last success `2026-11-24`.
  - Live `public_catalogue_state` (`Q6`, 1 R): `generation="93573a7c-0a9f-452e-8d89-a30e6f28ec68"`, **21 live public jobs** (`1..21`), **1 company** (`10a Labs`, added `2026-11-24T17:22:22.194Z`). Note: row contains internal `cursorSecret` (redacted, never printed/committed).
  - Owner-reported Turso Free dashboard (`2026-12-29`): Reads `8.04M / 500M` (`1.61%`), Writes `1,394,480 / 10M` (`13.94%`), Storage `1.87 GB / 5 GB` (`37.4%`), reset January 1.
- R6B-INSPECT live Supabase status (`2026-12-29T06:02Z`, owner-verified read-only SQL on `fahvirvrmozvkanmuwnu`): **CLOSED — MIGRATION READINESS COMPLETE (NOT applied)**
  - `supabase_migrations.schema_migrations`: latest recorded is `202612020001 — retire_saved_tracker`. None of `202612030001`, `202612110001`, `202612120001`, `202612120002` are recorded.
  - **Manual install confirmed (`202612030001`):** `ack_catalogue_usage_alert` and `record_catalogue_usage` BOTH exist with `SECURITY DEFINER=true`, `search_path=public, pg_temp`, `anon_exec=false`, `auth_exec=false`, `svc_exec=true`. **DO NOT blind-re-run `202612030001` SQL after `202612110001`** (it contains the old digit-rejecting regex and would regress the fix!).
  - **Missing items confirmed:** `get_catalogue_usage_evidence` (`202612120001`) absent; roles `catalogue_usage_reader`, `catalogue_usage_recorder`, `catalogue_usage_alert_acker` (`202612120002`) all absent; partial event `day1-2026-12-04T09-38-58-963Z-database` carries `action="other"` (`3,683` R, `partial=true`, `at=2026-12-04 09:43:39.019+00`), confirming old regex is still live.
  - **December ledger reconciliation:** `catalogue_usage_totals` (`2026-12`): `rows_read=8695`, `incomplete=true`, `updated_at=2026-12-29 05:06:15.40429+00`. `catalogue_usage_events` (`2026-12`): `67` events, sum `8,695` R (matches totals **exactly**). Delta vs earlier historical snapshot (`46` events / `8,581` R) = `+21` events / `+114` R (cause NOT assumed). Dashboard `8.04M` reads vs ledger `8,695` reads overlap remains unresolved.
  - **Still required before applying migrations:** verify `pg_class.relrowsecurity=true`, `has_table_privilege=false` for `PUBLIC`/`anon`/`authenticated`, presence of `catalogue_usage_endpoint_totals` & `catalogue_usage_alert_claims` & `catalogue_usage_events_month` index, and `pg_get_functiondef('public.record_catalogue_usage'::regproc)` for manual drift. Export read-only `2026-12` ledger snapshot before `2027-02-01` (auto-prune deletes `month < now() - 1 month` on first daily call!).
  - **Safe migration order (requires explicit owner approval):** (0) pre-check RLS/table grants + export `2026-12` snapshot; (1) baseline-record `202612030001` ONLY if using Supabase CLI (`migration repair --status applied`), do NOT re-run SQL; (2) apply `202612110001`; (3) apply `202612120001`; (4) apply `202612120002`.
  - **Temporary Turso token cleanup (caution):** Both R6B-INSPECT tokens (`a="rw"` unused, `a="ro"` used for `162 R / 0 W`) share DB `rid=293304f1-d1a3-4710-855a-58786c6c49bc` and auto-expire `2027-01-05`. **Do NOT run `turso db tokens invalidate`** blindly — it would revoke ALL DB tokens including Vercel production! Revoke individually if supported, or let auto-expire / coordinate rotation.
1. `Q1_control_row` (`SEARCH catalogue_day1_control USING INTEGER PRIMARY KEY`, max `1 R / 0 W`):
   `SELECT id, kill_switch, run_id, status, allowed_ids FROM catalogue_day1_control WHERE id = 1;`
2. `Q2_schema_inventory` (`SCAN sqlite_master`, est. `15–50 R / 0 W`; confirms whether `catalogue_day1_control_archive` and `public_jobs` exist before querying them):
   `SELECT name, type FROM sqlite_master WHERE type IN ('table','trigger') ORDER BY type, name LIMIT 50;`
3. `Q3_catalogue_meta` (`SCAN catalogue_meta`, est. `6–20 R / 0 W`):
   `SELECT key, value FROM catalogue_meta LIMIT 20;`
4. `Q4_approved_sources_pk` (`SEARCH catalogue_sources USING INDEX sqlite_autoindex_catalogue_sources_1 (id=?)`, max `3 R / 0 W`; omits protected URL columns):
   `SELECT id, provider, board_slug, api_region, company_id, scope, enabled, last_success_at, last_error, next_due_at, snapshot_count FROM catalogue_sources WHERE id IN ('69ad198e-39cc-4d97-be89-5fb94233c997','e367c903-b665-4ada-8f4e-d8e3906d23a0','812e70f2-f8e9-42fa-9200-1c73fa5c8c38');`
- **Removed unsafe R6A draft queries:** `catalogue_sources` has NO `name`/`status`/`last_checked_at` columns, and unrestricted `COUNT(*)` on `catalogue_jobs` (even via covering index `catalogue_job_source`) bills 1 read per matching index entry in libSQL — check provider dashboard first (**0 DB reads**).
- **Total worst-case reads (`Q1–Q4`):** `~25–75 R` (hard stop `2,000 R / 0 W`).

### 6.4 Option C1 vs Option C2 Recommendation
- **Option C1 (December recovery):** Reconcile Dec 4 unknown usage inside December (`2026-12`) and execute under `25,000 R / 28,500 W` before Jan 1. **Risk:** Only ~3 UTC days remain; December ledger is marked `incomplete` with unresolved dashboard/ledger overlap, leaving tight time margin for careful migration + reconciliation.
- **Option C2 (January recovery — RECOMMENDED):** Wait ~3 days for the `2027-01-01` UTC Turso monthly counter reset while keeping `kill_switch=1` and schedules OFF; perform read-only live inspection + Supabase migrations during Dec 29–31; verify `2026-12` historical partial evidence remains preserved intact (never deleted or cleared); then authorize Day 1 recovery in `2027-01` under a fresh, strictly metered `25,000 R / 28,500 W` ceiling (`2,000 R / 0 W` preflight + `23,000 R / 28,500 W` runner).
- **Important:** Do NOT assume January has already reset; verify provider dashboard billing cycle on or after `2027-01-01T00:00Z` before authorizing any live run.

### 6.5 Controlled 3-Source Collection Recovery (NOT Permanent Limit)
Validation sources only: **Meesho** (Lever, `69ad198e-39cc-4d97-be89-5fb94233c997`), **InMobi** (Greenhouse, `e367c903-b665-4ada-8f4e-d8e3906d23a0`), **Sarvam AI** (Ashby, `812e70f2-f8e9-42fa-9200-1c73fa5c8c38`).
- Full-board validation (`20–100` jobs, visible ID coverage), 72-hour public freshness window, two consecutive complete-board misses before closure, max `5,000` eligible public jobs cap, kill switch ON and schedules OFF until separately approved.

### 6.6 Temporary R5C Resource Inventory (Preserved — Do NOT Delete Yet)
- Cloudflare Worker `careerradar-staging`: live version `b2916775-23bf-4d84-8117-8729321fcf9a` (rollback versions preserved: `8b0ea182-4eba-4b37-832f-df17ed872e36` Dec 16 v#39, `bb2b0535-9e2d-4187-adbb-b39ae4978908` R5C pass #2).
- Private R2 prefix `careerradar-staging-fallback/r5c-staging/` (`r5c-staging-gen-001`, 104 objects, `17,568 B`). Pre-existing 502 objects (`2,878,069 B`) and `careerradar-backups` (3 objects, `685,822,936 B`) untouched.
- Scoped staging secrets: existing Dec 16 secrets preserved + 3 ephemeral `R5C_*` secrets.
- Cleanup recommendation (separate owner decision): delete `r5c-staging/` prefix only after R6 staging tests finish, and keep rollback `8b0ea182` until final production Worker cutover.

### 6.7 Automatic Source Discovery & Collection Roadmap (10 Milestones, Post-R6 — NOT Implemented)
Historical archive snapshot (verified 2026-12-04 in `catalogue/archive-storage.md`, SHA-256 `9112b9e2...`, `685,817,808 B`): **272,227 archived jobs, 20,513 company records, 15,142 source records, 6 metadata rows**. **These are historical archive counts, NOT current active inventory.**
1. Validate & recover surviving historical employer source records against current ATS endpoints.
2. Automatically discover new employers (seed registries, startup/tech directories, permitted public datasets).
3. Automatically identify official employer career pages (robots/rate-limit compliant, domain-verified).
4. Detect supported ATS platforms (Lever, Greenhouse, Ashby, plus permitted future adapters).
5. Validate & deduplicate candidate sources (domain + canonical board ID; reject aggregators/duplicates).
6. Controlled registration of approved eligible sources with per-source safety metadata.
7. Incremental collection of new & updated jobs inside bounded transactional batches & monthly budgets.
8. Closed/expired job detection (two consecutive complete-board misses + 72-hour public freshness window).
9. Automatic source health monitoring (zero-result, partial-board, HTTP error, and drift quarantine + alerts).
10. Budget-aware platform expansion & scheduling (never exceed Free-tier ceilings without explicit owner approval).

### 6.8 Phase R6B-LOCAL — Portable Recovery Adapter, Migration Plan & Private Dec Ledger Export (2026-12-29, Local Only)
> **ZERO live Turso reads/writes, ZERO live Supabase queries/mutations, ZERO R2/Cloudflare calls or deploys performed.** Option C2 (January recovery) remains selected direction; actual live execution is **NOT authorized**.

#### Adapter Implementation & Isolation
- Added `supabase/functions/_shared/day1RecoveryAdapter.ts` (`createDay1RecoveryAdapter`) implementing `RecoveryRunnerDeps` for `runDay1RecoveryFlow()`.
- Added optional `fetcher: typeof fetch = fetch` parameter to `meteredCatalogueWriter()` in `supabase/functions/_shared/catalogueWriteTransport.ts` (eliminates `globalThis.fetch` swapping).
- Fixed real post-ambiguity bug in `day1RecoveryRunner.ts` + `day1RecoveryAdapter.ts`: outer `catch` no longer downgrades `ambiguous_commit` to `aborted`, and `recordControlState` skips remote SQL while `writer.inTransaction === true` (keeping `kill_switch = 1` safely persisted by `executeAtomicRecoveryTransition`).
- Pre-`COMMIT` validation: runs `assertFreshnessWindow`, `verifyExactEligibilitySet`, and `computeMembershipHash` inside `inTransaction` before `COMMIT` so stale/wrong-ID catalogues roll back cleanly.
- Preserves `catalogue/day1-recovery-approval.json` (`authorizationEnabled: false`), `catalogue/day1-approval.json` untouched, and `LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A` guard in `scripts/day1-manual.mts`.
- Verified isolated prod Worker bundle (`esbuild` metafile): `18` modules, `110,740 B` raw / `26,827 B` gz, **`HAS_RECOVERY_ADAPTER=false`**, `LEAKS=[]`.

#### Exact Supabase Migration Execution, Post-Check & Rollback Plan (Requires Explicit Owner Approval)
> **Important:** Additive migrations are **NOT risk-free**. `CREATE OR REPLACE FUNCTION` replaces live RPC definitions atomically inside a transaction (taking brief locks on catalog metadata), and any `REVOKE`/`GRANT` drift or manual `202612030001` customization could break callers if overwritten blindly. Complete pre-check SQL and private December export FIRST.

1. **Step 0 — Read-only pre-check & private export (manual, zero mutations):**
   - Run the 12-query R6B-LOCAL read-only SQL pre-check in Supabase SQL Editor (`fahvirvrmozvkanmuwnu`) covering all 4 `catalogue_usage_*` tables, `relrowsecurity`, `pg_policies`, **`aclexplode` `PUBLIC` ACL (`grantee = 0`)**, `has_table_privilege` (`anon`/`authenticated`/`service_role`), indexes, column/constraint drift, `pg_get_functiondef`, `prosecdef`/`proconfig`, `schema_migrations`, and `pg_roles`.
   - Confirm **zero** `PUBLIC`, `anon`, or `authenticated` table privileges (note `202612030001` omitted explicit `REVOKE ... FROM PUBLIC` on tables — check live!).
   - Confirm `pg_get_functiondef` of live `record_catalogue_usage` matches `202612030001` except expected state (no unexpected manual customizations).
   - Export private `2026-12` snapshot across all 4 tables (see procedure below) before **`2027-02-01`**.
2. **Step 1 — Baseline history repair (optional, ONLY if using Supabase CLI migrations):**
   - **DO NOT re-run `202612030001_catalogue_usage_ledger.sql` DDL** (it would revert the digit-accepting regex if run after `202612110001`!).
   - Only if switching to CLI-managed migrations and after Step 0 confirms full parity: `supabase migration repair --status applied 202612030001` (requires separate owner approval).
3. **Step 2 — Apply `202612110001_usage_action_digits.sql`:**
   - Widens `p_action` regex from `^[a-z_/-]{1,80}$` to `^[a-z0-9_/-]{1,80}$`; keeps `SECURITY DEFINER`, `search_path = public, pg_temp`, `service_role`-only execute.
   - **Rollback:** Save exact live `pg_get_functiondef('public.record_catalogue_usage'::regproc)` from Step 0 before running; restoring that saved definition reverts immediately without touching table rows. (Do NOT blindly re-run `202612030001` file.)
4. **Step 3 — Apply `202612120001_usage_evidence_rpc.sql`:**
   - Adds `STABLE` read-only `get_catalogue_usage_evidence(text, bigint, bigint, integer DEFAULT 20)`.
   - Note documented quirk: malformed `p_month` returns `{"month": null, "rowsRead": null, ...}` (caught by TS validators).
   - **Rollback:** `DROP FUNCTION IF EXISTS public.get_catalogue_usage_evidence(text, bigint, bigint, integer);` (zero table/data impact).
5. **Step 4 — Apply `202612120002_usage_least_privilege_roles.sql`:**
   - Creates `NOLOGIN NOINHERIT` roles `catalogue_usage_reader`, `catalogue_usage_recorder`, `catalogue_usage_alert_acker`; grants single-RPC `EXECUTE` per role + preserves `service_role`.
   - Note: Custom-role JWT issuance is NOT enabled or claimed production-ready yet.
   - **Rollback:** `REVOKE` the role grants and `DROP ROLE` only if unused (verify `pg_auth_members` is empty first).
6. **Step 5 — Post-migration read-only verification:**
   - Re-run queries `2`, `4`, `5`, `8`, `9`, `10` from the pre-check script.
   - Confirm `public.get_catalogue_usage_evidence('2026-12', 0, 125000000, 50)` returns `rowsRead=8695`, `incomplete=true`, `partialEventCount=1`, `truncated=false`, and partial event `day1-2026-12-04T09-38-58-963Z-database` (`action="other"`, `3683`).
   - Confirm `catalogue_usage_events` row count remains `67` and sum remains `8,695`.

#### Private December 2026 Ledger Export Procedure (NEVER Commit to Public Repo)
Must be completed **before `2027-02-01`** (auto-prune in `record_catalogue_usage` deletes `catalogue_usage_events WHERE month < to_char((now() AT TIME ZONE 'UTC') - interval '1 month', 'YYYY-MM')` on first daily write):
1. In Supabase SQL Editor (read-only), export CSV or JSON downloads for **all 4 tables** filtered to `month = '2026-12'`:
   - `public.catalogue_usage_events` (expect **67** rows, sum **8,695**, including `3,683` partial `action='other'`)
   - `public.catalogue_usage_totals` (expect **1** row, `rows_read=8695`, `incomplete=true`)
   - `public.catalogue_usage_endpoint_totals` (export exact per-action sums for `2026-12`)
   - `public.catalogue_usage_alert_claims` (export exact claimed/delivered alert thresholds for `2026-12`)
2. Store exports **privately** (encrypted personal storage / password manager attachment / private backup outside git) — **NEVER** commit them to `preethu2896/Career-Radar` (public repo!).
3. Verify SHA-256 checksums of all 4 exported files and record ONLY checksums + row counts (not raw data) in private notes.
4. Keep the historical `2026-12` rows untouched in Supabase (never delete or reset `incomplete=true` or relabel `action='other'`).

### 6.9 Phase R6B-PRECHECK — Closure & Migration Approval Readiness (2026-12-29, Docs Only)
- **Verdict:** **`READY FOR OWNER APPROVAL`** (technical & security pre-checks passed; **independent private backup retention NOT verified — owner-accepted risk**; zero live migrations executed yet).
- **Owner-verified live evidence consolidated (`fahvirvrmozvkanmuwnu`, zero mutations):**
  - All 4 `catalogue_usage_*` tables exist with **RLS enabled**.
  - **Direct ACLs:** `PUBLIC` (`grantee = 0`), `anon`, and `authenticated` have **no grants**; `postgres` and `service_role` preserved.
  - **Effective table privileges (12/12 rows expected):** `anon` and `authenticated` = `false` (`SELECT`/`INSERT`/`UPDATE`/`DELETE`); `service_role` = `true` for all four.
  - Column defs, PKs, CHECK constraints, indexes, and both existing RPC bodies retrieved (raw DDL not pasted in chat).
  - `record_catalogue_usage` still uses old regex `^[a-z_/-]{1,80}$` (confirms `day1_manual` incompatibility); `ack_catalogue_usage_alert` exists (`SECURITY DEFINER`, `search_path = public, pg_temp`, `anon/auth=false`, `svc=true` from R6B-INSPECT).
  - `get_catalogue_usage_evidence` absent; 3 custom roles absent.
  - December 2026 ledger: **79 total rows** (`67` events + `1` monthly total + `10` endpoint totals + `1` alert claim), `8,695` recorded reads reconciled **exactly** against endpoint totals, `3,683` partial reads, `incomplete=true`.
- **Owner backup decision & free-tier rollback assessment (NO paid upgrade required for DDL rollback):**
  - **Independent private backup retention:** **NOT VERIFIED** (owner explicitly declined downloading an independent private copy at this stage and acknowledged the risk).
  - **Free-tier Supabase caveat:** Free plan does not provide automated downloadable daily backups or Point-in-Time Recovery (PITR).
  - **Safe DDL rollback established:** Migrations `202612110001`, `202612120001`, and `202612120002` do **not** alter, truncate, or delete any table rows. Rollback uses: (a) the previously retrieved `public.record_catalogue_usage` definition for `202612110001`, (b) `DROP FUNCTION IF EXISTS public.get_catalogue_usage_evidence(text, bigint, bigint, integer);` for `202612120001`, and (c) `REVOKE` + empty `pg_auth_members` check + `DROP ROLE` for `202612120002`. Wrap each migration and rollback inside `BEGIN; ... COMMIT;`.
  - **Note on remaining unitemized detail:** `pg_policies` (Query 3) and function-level `PUBLIC` ACL via `aclexplode` (Query 10) were not itemized separately in chat, though pending migrations explicitly execute `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated`.
  - **Auto-prune reminder:** `2026-12` detail rows in `catalogue_usage_events` remain eligible for automatic pruning starting **`2027-02-01`**.
- **Turso independence:** Migrations `202612110001`, `202612120001`, `202612120002` touch zero Turso resources/quotas and **can safely run before January 1** once explicitly approved by the owner.
- **Transactional execution requirement:** Current `.sql` files omit explicit `BEGIN; ... COMMIT;`; wrap each migration individually inside `BEGIN; ... COMMIT;` when executing manually so function + ACL updates commit atomically (`202612110001` -> `202612120001` -> `202612120002`). **Never** blindly re-run `202612030001`.
- **Production impact:** Zero changes to public browsing, Clerk auth, candidate profiles, resumes, 3-free-unlock tables, retired saving/tracking tables, or existing `catalogue_usage_*` rows. Brief catalog metadata lock during `CREATE OR REPLACE FUNCTION` on `record_catalogue_usage` (ms-scale).
- **Remaining live-execution wiring for `day1RecoveryAdapter.ts` (post-migrations, Option C2 January):**
  1. Remove `LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A` in `scripts/day1-manual.mts` ONLY after explicit owner authorization + enabled `day1-recovery-approval.json`.
  2. Async Hrana `executeAtomicRecoveryTransition` against live Turso (current `deps.db` is sync `SqlExecutor`).
  3. Wire real `runImportStatements` calling `incrementalCatalogue.ts` stages (replacing optional default stub).
  4. Wire real `buildBackupBytes` calling `scripts/incrementalBackup.ts`.
  5. Wire concrete `@aws-sdk/client-s3` `RecoveryR2Client` (`IfNoneMatch: "*"` immutable staging put).
  6. Wire live ATS `collectFeed` (`jobFeeds.ts`) with full-board visible-ID coverage (`20..100` jobs).
  7. Wire post-commit `drainPurgeOutbox` + public `/api/catalogue` read-back + operational alerts.
  8. **Cross-month fix:** Split `historicalEvidenceMonth = "2026-12"` from `currentBillingMonth = "2027-01"` (currently `validateRecoveryUsageEvidence` requires `HISTORICAL_PARTIAL_REQUEST_ID` inside `expectedMonth`).
  9. Confirm `TURSO_READ_BASELINE_MONTH = "2027-01"` / `TURSO_READ_BASELINE = 0` on fresh Jan 1 reset.

### 6.10 Phase R6B-MIGRATE — Production Verification Closed (`2026-12-31`, Migration Scope Only)
- **Status:** **PRODUCTION VERIFIED (migration scope only)** — owner manually executed `202612110001`, `202612120001`, and `202612120002` via Supabase SQL Editor (`fahvirvrmozvkanmuwnu`). Do **NOT** execute again.
- **Migration history note:** Installed manually via SQL Editor; `supabase_migrations.schema_migrations` was **NOT** modified (do not update history without separate owner approval).
- **Verified functions:**
  - `ack_catalogue_usage_alert`: `SECURITY DEFINER=true`, `search_path=public, pg_temp`, `volatility=v`.
  - `get_catalogue_usage_evidence`: `SECURITY DEFINER=true`, `search_path=public, pg_temp`, `volatility=s`.
  - `record_catalogue_usage`: `SECURITY DEFINER=true`, `search_path=public, pg_temp`, `volatility=v`, `has_digit_regex=true`, `has_for_update=true`.
- **Verified roles (`NOLOGIN`, `NOINHERIT`):** `catalogue_usage_reader`, `catalogue_usage_recorder`, `catalogue_usage_alert_acker`.
  - **Live vs. PGlite difference:** All 3 show `membership_count = 1` on live Supabase (`member=postgres`, `grantor=supabase_admin`, `admin_option=true`), vs `0` in local PGlite. These are expected Supabase administrative memberships — **do NOT revoke**. Zero unexpected application memberships found.
- **Verified ACLs & effective privileges:** `9/9` direct function `EXECUTE` grants (`is_grantable=false`; zero `PUBLIC`/`anon`/`authenticated`); `18/18` effective function checks passed; `96/96` effective table privilege checks passed; `4/4` tables RLS=`true`; unexpected direct table grants `[]`.
- **Historical December evidence & reconciliation:**
  - `get_catalogue_usage_evidence('2026-12', 0, 125000000, 50)`: `month=2026-12`, `cap=125000000`, `rowsRead=8790`, `truncated=false`, `incomplete=true`, `partialEventCount=1`.
  - Preserved partial event: `day1-2026-12-04T09-38-58-963Z-database`, `action=other`, `rowsRead=3683`, `at=2026-12-04T09:43:39.019+00:00`.
  - Record counts: `84` events (`+17`), `1` monthly total, `10` endpoint totals, `1` alert claim = **`96` total** (`+95` recorded reads vs prior `79`); `event_reads = monthly_reads = endpoint_reads = 8790`, `ledger_reconciled=true`. **NOT** complete Turso billing usage.
- **Updated rollback note (accounting for Supabase admin memberships):**
  - `202612110001`: restore previously retrieved `record_catalogue_usage` DDL inside `BEGIN; ... COMMIT;`.
  - `202612120001`: `BEGIN; DROP FUNCTION IF EXISTS public.get_catalogue_usage_evidence(text, bigint, bigint, integer); COMMIT;`.
  - `202612120002`: check `pg_auth_members` for **non-administrative** memberships (expect only the single `member=postgres, grantor=supabase_admin, admin_option=true` row per role — do **NOT** require `membership_count = 0` and do **NOT** revoke the admin row!), then `REVOKE` function/schema grants and `DROP ROLE` only if unused.
- **External branch note:** Production `main` externally at `34e036e07920e670269c2c7a789a0f4c216b33fd` (parallel frontend work; untouched).
- **Backup retention:** Remains **NOT VERIFIED** (owner-accepted risk; no paid backups/PITR purchased).
- **Operational guardrails:** Kill switch ON, schedules OFF, live recovery authorization OFF, zero Turso calls, zero deploys, additional cost `$0.00`.

### 6.11 Phase R6C — Local Recovery Adapter Wiring Complete (`2026-12-31`, Local Only)
- **Status:** IMPL: **YES**, LOCAL: **PASS**, STAGE: N/A, USER: NO, PROD: **NOT ENABLED**.
- **Implemented (`supabase/functions/_shared/day1RecoveryLiveWiring.ts` + cross-month updates in `day1RecoveryControl.ts`/`day1RecoveryAdapter.ts`/`day1RecoveryRunner.ts`):**
  1. Async Hrana atomic transition (`executeAsyncAtomicRecoveryTransition`, keeps `kill_switch=1`, archive read-back, no retry on `ambiguous_commit`).
  2. Real `incrementalCatalogue.ts` import wiring (`runIncrementalCatalogueImport` reusing outer `BEGIN IMMEDIATE` via `HotWriter` wrapper).
  3. Incremental backup payload builder (`buildIncrementalBackupPayload`, v1 JSONL + gzip + SHA-256).
  4. Concrete S3/R2 client (`createS3RecoveryR2Client` with `IfNoneMatch: "*"`, read-back verify, CAS `promoteCopy`, `ambiguous` handling).
  5. ATS full-board collector (`collectApprovedRecoveryBoards` via `collectFeed`, `20..100` jobs, visible-ID coverage, protected URLs stripped from summaries).
  6. Post-commit purge outbox, public `/api/catalogue` read-back (total + zero protected-link leak), and operational alerts (`runPostCommitPurgeAndVerify`).
  7. Cross-month evidence validation (`HISTORICAL_EVIDENCE_MONTH = "2026-12"` separated from `currentBillingMonth = "2027-01"`).
  8. January billing baseline validation (`validateBillingBaseline`, requires explicit `quotaResetConfirmed: true` and `2027-01+` dashboard timestamp — never assumes reset occurred).
  9. Authorized recovery entrypoint validator (`validateRecoveryEntryPointReady`, keeps `LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A` enforced).
- **Bundle safety:** Production Cloudflare Worker `esbuild` metafile: `18` modules, `110,740 B` raw / `26,827 B` gz, **`LEAKS=[]`**.
- **Tests:** `102/103` files (`769/770`) in full run + `8/8` targeted rerun of `tests/r6cRecoveryWiring.test.ts` after fixing `public_purge_outbox` mock row (`770/770` covered).
- **Remaining before live Option C2:** Verify actual January 2027 Turso quota reset on dashboard, obtain explicit owner authorization, then enable live execution in a separate phase.




