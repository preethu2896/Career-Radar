# DEVELOPMENT-CHECKLIST.md — Provisional Recovery Inventory

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** This is a **provisional recovery inventory**, not the lost original `DEVELOPMENT-CHECKLIST.md`.
>
> **Important:** The historical official checklist before SSD failure was **47/70**. That historical count is **NOT restored and NOT verified** in the surviving repository. Original IDs other than the six explicitly remembered unresolved IDs below are **NOT invented**.

## Status Legend

- `IMPL`: Implementation present in surviving commit `688a58b`
- `LOCAL`: Verified locally in Phase R1 (Node v24.24.0, 87 files / 642 tests)
- `STAGE`: Hosted staging verified
- `USER`: Real-user testing verified
- `PROD`: Production verified
- `MISSING`: Not present in surviving repo (`688a58b`) — reconstructed spec only
- `BLOCKED`: Blocked on external check, owner approval, or dependency

## Known Historical Unresolved IDs (Owner-Reported)

| ID | Description | Historical State | Current Surviving State (`688a58b`) |
| --- | --- | --- | --- |
| `SEC-04` | Security hardening (origin auth, rate limit, body limits, advisories) | Partially completed | Partial in `688a58b`; edge IPv6 rate limit & streaming limiter missing; 6 npm audit advisories open |
| `LAUNCH-05` | Final public launch readiness gate | Blocked | Blocked (frontend/MCP/SEO/payments/data ramp incomplete) |
| `MCP-03` | Remote MCP catalogue & external client acceptance | Disabled and incomplete | Disabled in prod; uses `@modelcontextprotocol/server` 2.4.0 on Vercel; edge protocol & external client testing missing |
| `FE-03` | Final frontend design & responsive acceptance | Incomplete | Implemented in `src/ui/`; final desktop/mobile acceptance pending |
| `DB-04` | Database capacity, usage ledger & migration gate | Blocked | Blocked (Day 1 ledger incomplete; pending DBOPT-05/06/09–13 specs missing in code) |
| `JOB-04` | Live job collection & Day 1 import completion | Blocked | Blocked (Day 1 aborted & rolled back; kill switch ON, schedules OFF) |

## Provisional Recovery Verification Inventory

| Area | Item | IMPL | LOCAL | STAGE | USER | PROD | Evidence / Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Recovery | Surviving repo audit (`688a58b`) | YES | YES | N/A | N/A | N/A | Phase R0 complete |
| Recovery | Node.js 24.24.0 runtime established | YES | YES | N/A | N/A | N/A | `/opt/nvm`, Phase R1 |
| Recovery | `npm ci` + `tsc` + `api:build` + `frontend:build` | YES | YES | N/A | N/A | N/A | Phase R1, exit 0 |
| Recovery | Surviving Vitest suite (87 files / 642 tests) | YES | YES | N/A | N/A | N/A | Phase R1, 63.97s |
| Recovery | Safe branch `recovery/post-688a58b` pushed | YES | YES | N/A | N/A | N/A | Phase R1B, `main` unchanged |
| Recovery | Governance & reconstruction docs (Phase R2) | YES | YES | N/A | N/A | N/A | Reconstructed, labeled provisional |
| Auth | Clerk auth, identity & required resume onboarding | YES | YES | UNVERIFIED | UNVERIFIED | UNVERIFIED | Surviving in `688a58b` (`202611290001_onboarding_resume.sql`) |
| Product | Retired save/follow/tracking features | YES | YES | UNVERIFIED | UNVERIFIED | UNVERIFIED | Retired in `14c6af9` (`202612020001_retire_saved_tracker.sql`) |
| Access | 3 free distinct apply-link unlocks (DB-enforced) | YES | YES | UNVERIFIED | UNVERIFIED | UNVERIFIED | `202611260001_application_access.sql`, `applicationAccess.test.ts` |
| Backup | R2 single-snapshot archive (685.82 MB, 272k jobs) | YES | YES | HIST | N/A | HIST | `archive-verification.json` (historical 2026-12-04) |
| DB | Incremental collection & run budget core | YES | YES | UNVERIFIED | N/A | BLOCKED | R6B-INSPECT Turso verified (`162 R / 0 W`): `kill_switch=1`, `aborted`, `rolledBack=1`, `21` live jobs / `10a Labs`, archive absent; Option C2 awaiting Jan 1 reset |
| DB | `DBOPT-05` bounded transactional batching (25 / 1 MB) | YES | YES | NO | N/A | NO | Phase R3B (`tests/dbopt05Batching.test.ts`); not prod verified |
| DB | `DBOPT-06` incremental pipeline simulation & fault tests | YES | YES | NO | N/A | NO | Phase R3D (`day1Eligibility.ts`, `tests/dbopt06Simulation.test.ts`); not prod verified |
| DB | `DBOPT-08` origin auth, canonical cache keys, circuit breaker | YES | YES | NO | N/A | NO | Phase R3G (`catalogueOriginSecurity.ts`, `december-public-browse-policy.json`, `tests/dbopt08OriginSecurity.test.ts`); not prod verified |
| DB | `DBOPT-09/10/11` unknown-counter & settled usage safety | YES | YES | NO | N/A | NO | Phase R3C (`tests/dbopt09UsageConcurrency.test.ts`); not prod verified |
| DB | `DBOPT-12` action-name digits & revised budgets | YES | YES | NO | N/A | YES (mig) | R6B-MIGRATE **PROD VERIFIED (migration scope)**: `202612110001` live (`has_digit_regex=true`, `has_for_update=true`, `SECURITY DEFINER`, `search_path=public, pg_temp`, `9/9` ACL, `96/96` table checks); Dec ledger `96` rows / `8,790 R` reconciled (`schema_migrations` NOT modified; backup **NOT VERIFIED**) |
| DB | `DBOPT-13` append-only recovery auth & atomic transitions | YES | YES | NO | N/A | PARTIAL (mig) | R6B-MIGRATE **PROD VERIFIED (Supabase migration scope)**; R6C local wiring complete (`day1RecoveryLiveWiring.ts`: async Hrana transition, import, backup, S3/R2 CAS, ATS collector, purge/verify, cross-month `2026-12`/`2027-01`, billing baseline check). Live Turso recovery **NOT enabled** (kill switch ON, schedules OFF, auth OFF) |
| Edge | Cloudflare Worker (`wrangler.jsonc` + Static Assets) | YES | YES | YES | NO | NO | R5C-OPT: private `careerradar-staging` v`b2916775` (rollback `8b0ea182`, `bb2b0535`); prod bundle 18 zero-dep modules |
| Edge | Sharded V2 R2 fallback catalogue | YES | YES | YES | NO | NO | R5C-OPT/R6A: `r5c-staging/` (**171 synthetic jobs hosted**; 5k local only); cold list `4/5/9 ms`, cold job `4/5/6 ms` CPU; R6A hardened `afterId` + pointer hash |
| Edge | Internal catalogue dispatch (no self-fetch) | YES | YES | YES | NO | NO | R5C-OPT: `internalInvocationsDelta` verified, `externalFetchCount = 0` across all hosted invocations |
| MCP | Lightweight discovery & OAuth (no full SDK load) | YES | YES | YES | NO | NO | R5C-OPT: discovery `0/0/0 ms` CPU, `intDelta = 0`; invalid/expired/revoked tokens all 401 + `www-authenticate` |
| MCP | Dependency-free edge MCP protocol | YES | YES | YES | NO | NO | R5C-OPT: official `@modelcontextprotocol/client@2.4.0` populated search (47 total, 5+5 disjoint, redacted, `<= 9 ms` CPU) |
| Security | IPv4/IPv6 `/64` normalization & bounded rate limit | YES | YES | NO | NO | NO | Phase R3G/R4A/R5A (`BoundedOriginRateLimiter`, 2,048 max, expiry-first, fail closed) |
| Security | Streaming body limits (64 KiB MCP / 16 KiB OAuth) | YES | YES | NO | NO | NO | Phase R5A (`src/mcp/bodyLimit.ts`); cancels oversized streams mid-read, fatal UTF-8, prototype guard |
| Security | GitHub privacy & `main` branch protection | BLOCKED | NO | N/A | N/A | NO | Repo public, `main` unprotected, Dependabot off |
| Security | npm audit (6 advisories; 5 prod) | BLOCKED | YES | N/A | N/A | NO | All 5 prod via `@vercel/blob@2.9.0` (4 high + 1 Win-only crit `cross-spawn`); 0 Worker exposure; fix in separate `@vercel/blob@3` PR |
| Launch | SEO (crawlable HTML, sitemap, robots, JSON-LD, llms.txt) | MISSING | NO | NO | NO | NO | Planned only |
| Launch | Payments ($1/$2.50/$9 proposal) | MISSING | NO | NO | NO | NO | Owner approval required |
