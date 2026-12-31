# KNOWN-ISSUES.md

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** Consolidates verified open issues from Phases R0–R1B and unresolved historical gaps reported by the owner.

## 1. Repository & Security Findings (Verified R1)

1. **Public GitHub repository:** `preethu2896/Career-Radar` is currently `public` (benchmark JSONs, research CSVs, docs, and source are publicly readable).
   - *Trade-off:* GitHub Free enforces branch protection on **public** repos, not private repos. Decide carefully before toggling visibility.
2. **`main` branch unprotected:** GitHub API returned `HTTP 404: Branch not protected`.
3. **Dependabot security updates disabled.**
4. **Open `npm audit` advisories (6 total — NOT auto-fixed):**
   - `cross-spawn` 7.0.0–7.1.0 (CRITICAL): Windows command/argument injection advisories (`GHSA-ghv9-86vm-4v8m`, `GHSA-m6qr-m48x-3xhh`, `GHSA-w3gc-668g-rf8f`). Non-breaking fix available.
   - `zod` `<4.6.6` (HIGH, 4 entries transitive via `@vercel/blob@2.9.0` -> `@vercel/oidc` -> `@vercel/cli-config`): `GHSA-mrhx-c7xc-m3w5`. Audit reports breaking `@vercel/blob@3.0.1` required.
   - `semver` 6.0.0–6.3.1 (MODERATE, dev): `GHSA-rfgr-cjwv-66j6`. Non-breaking fix available.
5. **Incomplete full-history credential-content audit:** Phase R1 scanned file paths across all history and regex-scanned source/docs/configs at `HEAD` (zero secrets found), but did not scan contents of every historical git blob or large CSV/image binary.

## 2. Data Recovery & Operational Blockers

6. **Lost local commits (`688a58b` -> `d183807`):** Not recoverable from GitHub (`HTTP 422`). Gap is 11 test files / 75 tests.
7. **Incomplete Day 1 usage ledger (`DB-04`, `JOB-04`):** Dec 4 run (Meesho 60, InMobi 64, Sarvam AI 47) aborted when a DB request failed without usable counters. Rollback verified; historical public eligible count 21; lower bound 4,694 reads / 4,246 writes. Exact missing provider usage is unknown. **Do not clear ledger or retry imports without approval.**
8. **Missing pending Supabase migrations (historically local, absent in `688a58b`):**
   - `202612110001_usage_action_digits.sql`
   - `202612120001_usage_evidence_rpc.sql`
   - `202612120002_usage_least_privilege_roles.sql`
   Live migration state must be verified separately before re-authoring or applying.

## 3. Historical Unresolved Acceptance Gaps (MCP & Edge)

9. **Genuinely cold healthy MCP cache miss:** Not yet verified in hosted staging.
10. **Genuinely cold emergency R2 job-detail request:** Not yet verified in hosted staging.
11. **Live Supabase OAuth & migration verification:** Incomplete.
12. **Real external AI client testing (`MCP-03`):** Incomplete.
13. **Shared Cloudflare quota headroom:** CareerRadar and Zipora share the same Cloudflare account; daily quota planning budget (50k req/day) not implemented.

## 4. Product & Pre-Launch Gaps

14. **Final frontend design & responsive acceptance (`FE-03`):** Incomplete.
15. **Payments policy & integration:** Proposed $1 / $2.50 / $9 requires owner approval.
16. **SEO & AI discovery:** Planned only (`sitemap.xml`, `robots.txt`, JSON-LD, `llms.txt`, `skills.md`).
17. **Chunking warning in Vite build:** `src/services/auth.ts` is both dynamically imported by `clerkAuth.ts` and statically imported by 11 modules (non-fatal warning).
18. **Outdated `README.md`:** Still describes Phase 1 foundation (preserved for history; superseded by `docs/PROJECT-STATUS.md`).
19. **Mandatory R6 live-recovery gate (`executeAtomicRecoveryTransition` — WIRED LOCALLY in R6A):** `day1RecoveryRunner.ts` wires `executeAtomicRecoveryTransition`, bounded preflight, archive read-back, ambiguous commit, `committed_incomplete`, and usage reconciliation into `scripts/day1-manual.mts` (fails closed by default). Live adapter execution, live Supabase migrations (`202612110001`, `202612120001`, `202612120002`), bounded live read-only inspection, and C1 vs C2 decision remain pending explicit owner approval.
20. **Worker bundle transitive imports (RESOLVED in Phase R5A):** Extracting `catalogueUsageConstants.ts` removed `day1RecoveryControl.ts`, `catalogueRunBudget.ts`, and `catalogueWriteTransport.ts` from the public Worker bundle (zero SDK, zero `zod`, zero recovery code).
21. **Edge MCP protocol execution (HOSTED STAGING PASS in R5C-OPT):** Dependency-free edge MCP protocol (`edgeProtocol.ts`), 4 tools, strict validators, and internal in-process dispatch are wired directly into `cloudflareWorker.ts` (zero SDK/zod/self-fetch/staging leak). Private hosted staging (`careerradar-staging` v`b2916775`, **171 synthetic jobs**; 5,000-job scale local only) passed populated official MCP SDK search/filter/pagination/redaction and all 12 correlated CPU scenarios (`<= 9 ms` CPU). Real external AI client verification (`MCP-03`), live Supabase OAuth RPC parity, and R6 remain pending owner approval.
22. **R2 REST API 403 with scoped token:** Direct REST calls to `/r2/buckets/careerradar-staging-fallback/*` return HTTP 403 (`code: 10000`) under the current scoped token, while the Worker's native `CATALOGUE_PRIVATE_R2` binding works cleanly (strictly isolated under `r5c-staging/`). Do not broaden token permissions to account-wide R2 without explicit approval.
23. **`get_catalogue_usage_evidence` malformed-month behavior & R5C-OPT pagination edge fix:** Migration `202612120001` returns `month: null, rowsRead: null` on invalid `p_month` rather than throwing (mitigated by strict TS validation). Also, R6A fixed `catalogueFallbackV2.ts` so `afterId` advances before skipping an individually expired boundary row, and rejects empty/malformed `pointer.manifestSha256` fail-closed.
24. **R6B-INSPECT closed (Turso & Supabase read-only complete); prod npm advisory tree open:** Live Turso (`162/2000 R`, `0 W`, `kill_switch=1`, `21` jobs / `10a Labs`) and owner-verified live Supabase (`fahvirvrmozvkanmuwnu`: `67` Dec events = `8,695 R`, `incomplete=true`, `1` partial `3,683 R` as `action="other"`) are complete. All 5 production npm advisories stem from `@vercel/blob@2.9.0` (zero Worker exposure; remediate via `@vercel/blob@3.0.1` in a separate PR).
25. **Supabase `202612030001` manually installed & `2027-02-01` prune window:** `schema_migrations` stops at `202612020001`, yet `record_catalogue_usage` and `ack_catalogue_usage_alert` already exist (`202612030001` applied manually; do NOT re-run DDL after `202612110001`). Direct table RLS/privileges and `pg_get_functiondef` drift still need read-only verification before migrations `202612110001` -> `202612120001` -> `202612120002`. Export `2026-12` ledger evidence before `2027-02-01` (auto-prune deletes `month < now() - 1 month`). Both temp Turso tokens share `rid=293304f1...` and auto-expire `2027-01-05` — do NOT blindly run `turso db tokens invalidate`.
26. **R6B-LOCAL closed; live gates remain:** Portable `day1RecoveryAdapter.ts` is implemented and locally verified (`102/102` files, `762/762` tests) while keeping `authorizationEnabled: false` and `LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A`. Note: `202612030001` omits explicit `REVOKE ALL ON TABLE ... FROM PUBLIC` (only revokes from `anon, authenticated`); run the R6B-LOCAL read-only `aclexplode` pre-check script on live Supabase to verify no default/manual `PUBLIC` table grants exist before applying migrations.
27. **R6B-PRECHECK verdict — `READY FOR OWNER APPROVAL` (private backup NOT verified, owner-accepted risk):** Owner confirmed RLS enabled on all 4 `catalogue_usage_*` tables, direct ACLs `PUBLIC`/`anon`/`authenticated` = no grants (`postgres`/`service_role` preserved), effective privs `anon`/`authenticated` all `false`, `service_role` all `true` (12/12 rows expected). Owner elected **not** to download an independent private backup at this stage (explicitly **NOT verified**; Supabase Free lacks automated downloadable backups/PITR). Safe DDL rollback is still achievable without paid upgrades because `202612110001`/`120001`/`120002` do not alter/delete table rows and `record_catalogue_usage` can be restored from the retrieved pre-migration definition. `2027-02-01` auto-prune window for `2026-12` detail rows remains active. Separately, before live **January 2027** Option C2 recovery, split `historicalEvidenceMonth = "2026-12"` from `currentBillingMonth = "2027-01"` in `validateRecoveryUsageEvidence()`.
28. **R6B-MIGRATE closed (`PROD VERIFIED` migration scope only, `2026-12-31`):** Owner manually executed `202612110001`, `202612120001`, `202612120002` via Supabase SQL Editor (`fahvirvrmozvkanmuwnu`). Security checks passed (`9/9` direct func ACLs `is_grantable=false`, `18/18` effective func checks, `96/96` effective table checks, 4/4 RLS=`true`, unexpected grants `[]`). All 3 custom roles have `membership_count=1` (`member=postgres`, `grantor=supabase_admin`, `admin_option=true` — expected Supabase admin membership, unlike PGlite `0`; do NOT revoke). Manual install is separate from `schema_migrations` (do NOT modify `schema_migrations` without separate approval). Dec ledger: `96` rows (`84` events / `1` total / `10` endpoint totals / `1` alert claim = `8,790 R` reconciled exact; `+17` events / `+95 R` vs prior `79`). Independent private backup retention remains **NOT VERIFIED**. Production `main` externally at `34e036e07920e670269c2c7a789a0f4c216b33fd` (untouched).
29. **R6C local recovery adapter wiring complete; live Option C2 still gated (`2026-12-31`):** Added `day1RecoveryLiveWiring.ts` (all 9 wiring items implemented locally, `authorizationEnabled: false`, `LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A` preserved, zero leaks into prod Worker bundle `18` modules / `110,740 B` raw / `26,827 B` gz). Remaining before live Option C2: owner confirmation of actual January 2027 Turso quota reset + explicit live authorization + swapping `scripts/day1-manual.mts` live gate only when approved.

