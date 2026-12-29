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
| DB | Incremental collection & run budget core | YES | YES | UNVERIFIED | N/A | BLOCKED | Surviving baseline; Day 1 aborted |
| DB | `DBOPT-05` bounded transactional batching (25 / 1 MB) | YES | YES | NO | N/A | NO | Phase R3B (`tests/dbopt05Batching.test.ts`); not prod verified |
| DB | `DBOPT-06` incremental pipeline simulation & fault tests | YES | YES | NO | N/A | NO | Phase R3D (`day1Eligibility.ts`, `tests/dbopt06Simulation.test.ts`); not prod verified |
| DB | `DBOPT-08` origin auth, canonical cache keys, circuit breaker | YES | YES | NO | N/A | NO | Phase R3G (`catalogueOriginSecurity.ts`, `december-public-browse-policy.json`, `tests/dbopt08OriginSecurity.test.ts`); not prod verified |
| DB | `DBOPT-09/10/11` unknown-counter & settled usage safety | YES | YES | NO | N/A | NO | Phase R3C (`tests/dbopt09UsageConcurrency.test.ts`); not prod verified |
| DB | `DBOPT-12` action-name digits & revised budgets | YES | YES | NO | N/A | NO | Phase R3E (`202612110001_usage_action_digits.sql`, `day1-recovery-budget.json`); migration NOT applied live |
| DB | `DBOPT-13` append-only recovery auth & atomic transitions | YES | YES | NO | N/A | NO | Phase R3F (`day1RecoveryControl.ts`, `202612120001`, `202612120002`); migrations NOT applied live |
| Edge | Cloudflare Worker (`wrangler.jsonc` + Static Assets) | YES | YES | HIST | NO | NO | Phase R4A (`catalogueGatewayCore.ts`, `cloudflareWorker.ts`, `wrangler.jsonc`); NOT deployed |
| Edge | Sharded V2 R2 fallback catalogue | YES | YES | NO | NO | NO | Phase R4B (`catalogueFallbackV2.ts`, `tests/catalogueFallbackV2R4B.test.ts`); isolated mocks only, NOT deployed |
| Edge | Internal catalogue dispatch (no self-fetch) | MISSING | NO | NO | NO | NO | Lost post-`688a58b` |
| MCP | Lightweight discovery & OAuth (no full SDK load) | PARTIAL | NO | NO | NO | NO | OAuth exists on Vercel; SDK still bundled |
| MCP | Dependency-free edge MCP protocol | MISSING | NO | NO | NO | NO | Still uses `@modelcontextprotocol/server` 2.4.0 |
| Security | IPv4/IPv6 `/64` normalization & bounded rate limit | MISSING | NO | NO | NO | NO | Lost post-`688a58b` |
| Security | Streaming body limits (64 KiB MCP / 16 KiB OAuth) | PARTIAL | NO | NO | NO | NO | Partial body check in `api/assistant.mjs` |
| Security | GitHub privacy & `main` branch protection | BLOCKED | NO | N/A | N/A | NO | Repo public, `main` unprotected, Dependabot off |
| Security | npm audit (6 advisories) | BLOCKED | YES | N/A | N/A | NO | 1 mod, 4 high, 1 crit (no auto-fix) |
| Launch | SEO (crawlable HTML, sitemap, robots, JSON-LD, llms.txt) | MISSING | NO | NO | NO | NO | Planned only |
| Launch | Payments ($1/$2.50/$9 proposal) | MISSING | NO | NO | NO | NO | Owner approval required |

## Frontend notebook — frontend/redesign

- [x] F1A reference research accepted. Existing brand and homepage locked.
- [x] F1B isolated foundations and private review built and tested locally. See [frontend standards and verification](FRONTEND-FOUNDATIONS.md).
- [x] Owner accepted F1B implementation and local verification.
- [x] Targeted review and private comparisons completed. Hero and footer locked. See [revised roadmap](FRONTEND-TARGETED-REVIEW.md).
- [x] F2 Alternative A approved and implemented with compact navigation and a three-line menu icon.
- [x] F2 local header checks and five-size visual comparisons completed. See [F2 evidence and limits](FRONTEND-TARGETED-REVIEW.md#f2-direct-navigation).
- [ ] Owner acceptance of F2 and authenticated browser verification remain open.
- [ ] Review one section at a time after F2 acceptance. Homepage sections and dedicated pricing require individual approval. Payments require separate authorization.
- [ ] FE-03 remains incomplete. Hosted staging, real-user and production verification remain open.
