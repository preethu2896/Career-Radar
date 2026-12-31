# PROJECT-STATUS.md

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** Grounded strictly in verified repository state on `recovery/post-688a58b` (`688a58bda1a7bc49d0dcc06a061437c3eed95bf9`). Historical pre-SSD facts are clearly separated and **not** claimed as currently verified.

## 1. Current Verified State (Phases R0–R1B)

| Dimension | Verified Status |
| --- | --- |
| Surviving GitHub checkpoint | `688a58bda1a7bc49d0dcc06a061437c3eed95bf9` (2026-12-04) |
| Production branch (`main`) | Unchanged at `688a58bda1a7bc49d0dcc06a061437c3eed95bf9` |
| Active recovery branch | `recovery/post-688a58b` (pushed & tracking `origin/recovery/post-688a58b`) |
| Vercel deployment safeguard | Owner set Ignored Build Step -> "Only build production"; latest visible deploy remains Dec 4 (`688a58b`) |
| Runtime verified | Node.js `v24.24.0` / `npm v11.21.3` (via `/opt/nvm`) |
| TypeScript (`tsc --noEmit`) | PASS (exit 0, Phase R1) |
| API build & isolation checks | PASS (exit 0, 5 bundles + 2 checks, Phase R1) |
| Frontend build (`vite build`) | PASS (exit 0, 1813 modules in 7.34s, Phase R1) |
| Vitest isolated suite | **`103` files / `770` tests PASS** (R6C: 102/103 full run + 8/8 targeted rerun after mock fix, Node v24.24.0) |
| `DBOPT-05` bounded batching | IMPL: YES, LOCAL: YES, STAGE: NO, PROD: NO (Phase R3B) |
| `DBOPT-09/10/11` usage/concurrency | IMPL: YES, LOCAL: YES, STAGE: NO, PROD: NO (Phase R3C) |
| `DBOPT-06` simulation & eligibility | IMPL: YES, LOCAL: YES, STAGE: NO, PROD: NO (Phase R3D) |
| `DBOPT-12` action digits & budgets | IMPL: YES, LOCAL: YES, STAGE: NO, PROD: NO (Phase R3E; migration NOT applied live) |
| `DBOPT-13` recovery auth & roles | IMPL: YES, LOCAL: YES, STAGE: NO, PROD: NO (Phase R3F; migrations NOT applied live) |
| `DBOPT-08` origin security & breaker | IMPL: YES, LOCAL: YES, STAGE: NO, PROD: NO (Phase R3G; Stage A local recovery complete) |
| `R4A` Cloudflare Worker & Static Assets | IMPL: YES, LOCAL: YES, STAGE: HIST, PROD: NO (NOT deployed; parallel UI on `frontend/redesign`) |
| `R4B` Sharded V2 R2 fallback catalogue | IMPL: YES, LOCAL: YES, STAGE: NO, PROD: NO (immutable manifest + `AMBIGUOUS_PROMOTION` added in R5C preflight) |
| `R4C` Worker R2/ops wiring & shared Vercel proxy | IMPL: YES, LOCAL: YES, STAGE: NO, PROD: NO (Vercel `preview`/`production` default `requireUsageEvidence=true`) |
| `R5A` Lightweight edge MCP, OAuth, body limits & dispatch | IMPL: YES, LOCAL: YES, STAGE: NO, PROD: NO (early PKCE `S256` required in R5C preflight) |
| `R5B` Dependency-free edge MCP execution & closure | IMPL: YES, LOCAL: YES, STAGE: NO, PROD: NO (official SDK client passed against real local `workerd` + R2) |
| `R5C` Hosted staging verification (`R5C-OPT`) | IMPL: YES, LOCAL: PASS, STAGE: **PASS** (private `careerradar-staging` v`b2916775`; **171 synthetic jobs hosted** — 5,000-job benchmark is **local only**; populated MCP SDK search 47 total / 5+5 disjoint / redacted; cold search `1/1/2 ms`, cold emg R2 list `4/5/9 ms`, cold emg R2 job `4/5/6 ms`, SDK max `9 ms`; 251/500 invocations, 99/500 R2 Class A, ~473/2000 Class B, 17,568 B / 50 MB; Zipora 1 req untouched), USER: NO, PROD: NO |
| `R6A` Live recovery prep & runner wiring | IMPL: YES (`day1RecoveryRunner.ts`, wired into `day1-manual.mts`, `catalogueFallbackV2.ts` expired-`afterId` & pointer hash hardening), LOCAL: PASS (`101/101` files, `754/754` tests), STAGE: N/A, USER: NO, PROD: NO |
| `R6B-INSPECT` Live read-only DB verification (Option C2 prep) | IMPL: N/A, LOCAL: PASS, LIVE TURSO: **PASS** (`162/2000 R`, `0 W`, `a="ro"`; `kill_switch=1`, `aborted`, `rolledBack=1`, `run_id=day1-2026-12-04T09-38-58-963Z`, archive absent, `21` live jobs / `10a Labs`, 3 sources verified; dashboard `8.04M/500M R`, `1.39M/10M W`, `1.87/5 GB`, Jan 1 reset owner-confirmed, not yet observed), LIVE SUPABASE: **PASS** (owner SQL verified on `fahvirvrmozvkanmuwnu`: `schema_migrations` stops at `202612020001`; `202612030001` manually installed w/ `SECURITY DEFINER`, `search_path=public, pg_temp`, `anon/auth=false`, `svc=true`; `202612110001` pending [`action="other"` confirmed]; `202612120001` & `202612120002` absent; Dec ledger `67` events = `8,695` R, `incomplete=true`, `1` partial `3,683` R; RLS/table privileges check still required before migrations), USER: NO, PROD: NO |
| `R6B-LOCAL` Portable recovery adapter & migration safety prep | IMPL: **YES** (`day1RecoveryAdapter.ts`, optional injected `fetcher` in `catalogueWriteTransport.ts`, `ambiguous_commit` status preservation in `day1RecoveryRunner.ts`, `LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A` & disabled defaults preserved), LOCAL: **PASS** (`102/102` files, `762/762` tests; PGlite live-parity 67-row/8,695-R migration + idempotency + `202612030001` regression proof; 12 read-only SQL pre-check queries syntax-verified; prod Worker bundle `18` modules / `110,740 B` raw / `26,827 B` gz, `HAS_RECOVERY_ADAPTER=false`, `LEAKS=[]`), STAGE: N/A (zero live calls), USER: NO, PROD: NO |
| `R6B-PRECHECK` Closure & migration readiness | IMPL: N/A (docs only), LOCAL: PASS (SQL/migration audit complete), LIVE SUPABASE: **READY FOR OWNER APPROVAL** (owner confirmed: RLS enabled on all 4 tables; direct ACL `PUBLIC`/`anon`/`authenticated` = no grants, `postgres`/`service_role` preserved; effective privs `anon`/`auth` all `false`, `service_role` all `true`; 12/12 rows expected; 79 Dec rows = 8,695 R exact; old regex live; `get_catalogue_usage_evidence` & 3 roles absent; **independent private backup retention: NOT VERIFIED — owner accepted risk**; `2027-02-01` auto-prune window still active; **zero migrations executed**), USER: NO, PROD: NO |
| `R6B-MIGRATE` Live Supabase execution (owner-approved) | IMPL: YES, LOCAL: PASS, STAGE: N/A, USER: NO, PROD: **VERIFIED (migration scope only — manual SQL Editor install, `schema_migrations` NOT modified)** (`202612110001`, `202612120001`, `202612120002` applied on `fahvirvrmozvkanmuwnu`: 3 RPCs verified, 3 `NOLOGIN`/`NOINHERIT` roles w/ expected admin membership `postgres<-supabase_admin`, `9/9` direct func ACLs `is_grantable=false`, `18/18` effective func checks, `96/96` effective table checks, 4/4 RLS=`true`, unexpected grants `[]`; Dec evidence `rowsRead=8790`, `incomplete=true`, `partialEventCount=1` [`3683 R`, `action=other`], `96` rows [`84/1/10/1`] reconciled exact; **NOT complete Turso billing**; **private backup retention: NOT VERIFIED**; `main` externally at `34e036e` untouched) |
| `R6C` Local recovery adapter wiring (all 9 items) | IMPL: **YES** (`day1RecoveryLiveWiring.ts`, cross-month `2026-12`/`2027-01` & billing baseline validators in `day1RecoveryControl.ts`/`day1RecoveryAdapter.ts`/`day1RecoveryRunner.ts`; live gate `LIVE_RECOVERY_ADAPTER_NOT_ENABLED_IN_R6A` & `authorizationEnabled=false` preserved), LOCAL: **PASS** (root `tsc`, strict zero-Node Worker `tsc`, `api:build`, `frontend:build`, `wrangler --dry-run`, `esbuild` `18` modules / `110,740 B` raw / `26,827 B` gz / `LEAKS=[]`, `102/103` full Vitest + `8/8` targeted rerun of `r6cRecoveryWiring.test.ts`), STAGE: N/A, USER: NO, PROD: **NOT ENABLED** |
| Post-R6 Roadmap | Automatic source discovery & expansion planned (NOT implemented; 272,227/20,513/15,142 historical archive figures unvalidated) |
| Working tree | Clean after R6C local wiring checkpoint |
| Dependency audit (`npm audit`) | 6 total (5 prod via `@vercel/blob@2.9.0`: 4 high + 1 Windows-only critical `cross-spawn`; 1 dev mod — not auto-fixed; zero Worker exposure) |

## 2. Five-Stage Verification Separation

- **Implementation:** Surviving `688a58b` baseline present; post-`688a58b` Worker/DBOPT/R2-V2/edge-MCP work is **MISSING** from GitHub.
- **Local Testing:** Verified for `688a58b` only (642/642 tests under Node 24.24.0).
- **Hosted Staging:** Historical Cloudflare staging (`https://careerradar-staging.preethambhandary385.workers.dev`) is **UNVERIFIED** in this recovery environment.
- **Real-User Testing:** **UNVERIFIED** post-recovery.
- **Production Verification:** **UNVERIFIED** post-recovery. Day 1 import remains aborted/rolled back; kill switch ON; schedules OFF.

## 3. Historical Pre-SSD State (NOT Currently Verified)

Reported by owner prior to laptop SSD failure (unpushed commits lost with SSD):

- Last reported local checkpoint: `d183807057887ce6a2978825f911de03f21dd4d3` (**HTTP 422 — not found on GitHub**)
- Historical official checklist: `47/70` (**NOT restored**)
- Historical regression suite: `98 test files, 717 tests passed` (gap vs. surviving: **-11 files, -75 tests**)
- Historical Cloudflare Worker dry-run bundle: ~`255.36 KiB` (`56.23 KiB` gzip)
- Historical hosted bounded staging probes: 37/37 functional probes, 21 correlated CPU samples (median 2 ms, max 9 ms)
- Historical Day 1 abort (2026-12-04): Meesho (60), InMobi (64), Sarvam AI (47); rollback verified; public eligible total 21 (historical, not live); incomplete usage ledger with lower bound 4,694 reads / 4,246 writes.

## 4. What Blocks Public Launch Right Now

1. Missing post-`688a58b` source code (DBOPT-05/06/08/09–13, Cloudflare Worker, R2 V2 shards, edge MCP, IPv6 rate limit, streaming body limits).
2. Unreconciled Day 1 incomplete usage ledger and disabled job collection.
3. Unresolved MCP acceptance gaps (`MCP-03`) and real external AI client testing.
4. Final frontend design & responsive acceptance (`FE-03`).
5. Payments policy approval (proposed $1/$2.50/$9) and implementation.
6. SEO / AI discovery implementation (planned, not built).
7. Security governance decisions (repo visibility vs. branch protection, 6 npm audit advisories, Dependabot).
