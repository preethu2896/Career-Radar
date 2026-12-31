# ENGINEERING-LEARNING-LOG.md

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** Started fresh on `recovery/post-688a58b` after the local SSD failure. Earlier learning log entries were not present on GitHub and are not fabricated.

## Entry 1 — 2026-12-28 — Phase R0: Disaster Recovery Repository Audit
- **Lesson:** Treat historical reports (e.g., 47/70 checklist, 717 tests, local commit `d183807`) as unverified references until confirmed directly against remote Git refs and APIs.
- **Evidence:** GitHub API confirmed `d183807` does not exist on GitHub (`HTTP 422`); surviving `HEAD` is `688a58bda1a7bc49d0dcc06a061437c3eed95bf9` with 87 test files (11 fewer than historical 98).
- **Rule reinforced:** Always push verified checkpoints to a non-production remote branch.

## Entry 2 — 2026-12-28 — Phase R1: Pre-Push Deployment Gate & Isolated Baseline
- **Lesson 1 (CI/CD Safety):** Checking GitHub commit statuses before pushing a new branch caught an active Vercel integration with no `git.deploymentEnabled` override in `vercel.json`. Stopping prevented an unintended preview build.
- **Lesson 2 (GitHub Free Trade-off):** Branch protection works on public repos on GitHub Free, but stops enforcing if visibility is switched to private.
- **Lesson 3 (Transitive Advisories):** Even when `package.json` pins `zod@4.6.7`, `@vercel/blob@2.9.0` bundles an older nested `zod` (`<4.6.6`) via `@vercel/cli-config`.
- **Lesson 4 (Isolated Verification):** Disposable PGlite Postgres instances + mocked `globalThis.fetch` checks let us verify 87 test files (642 tests) and 5 API bundles with zero production credentials or reads.

## Entry 3 — 2026-12-28 — Phase R1B: Same-SHA Commit Status & Dashboard Safeguards
- **Lesson:** GitHub commit statuses attach to a commit SHA, not a branch name. A brand-new branch at `main`'s exact SHA inherits `main`'s existing Vercel status. Always compare `updated_at` before/after push and verify dashboard-only settings (Vercel Ignored Build Step) manually when no Vercel API token is available.

## Entry 4 — 2026-12-28 — Phase R2: Separating Reconstructed Specs from Verified Code
- **Lesson:** When recovering from data loss, never mark a reconstructed specification or historical benchmark as "done." Keep five distinct status columns (`IMPL`, `LOCAL`, `STAGE`, `USER`, `PROD`) and label every reconstructed document clearly so future engineers never confuse historical intent with current verified code.

## Entry 5 — 2026-12-28 — Phase R3B: DBOPT-05 Rollback Accounting Bug Caught by Test
- **Bug caught:** Inside `guardedWriter`'s `tx.rollback()`, charging the confirmed `ROLLBACK` cost while `budget.stopped` was already `true` threw `CEILING_REACHED_RUN_KILLED` and tricked `inTransaction` into reporting `failed_transaction` instead of `confirmed_rollback`.
- **Fix:** Save/restore `budget.stopped` around the `ROLLBACK` charge so the real cost is recorded truthfully while keeping the budget halted for future ordinary work.
- **Additional win:** Enforcing exact UTF-8 serialized `/v2/pipeline` byte length (not JS UTF-16 `.length`) accurately handles multibyte emojis/Unicode and JSON protocol overhead.

## Entry 6 — 2026-12-28 — Phase R3C: Monotonic Latches, FIFO Queues & Typed Recovery Allowlists
- **Lesson 1 (Reader Concurrency):** A monotonic `unknownFailure` latch (`false -> true` only) plus `inFlight`/`pending` settlement tracking ensures overlapping successes never hide earlier unknown-counter failures and `queueSettledOriginUsage` always reports the final settled state (`complete | partial | unknown`).
- **Lesson 2 (FIFO Poisoning):** Serializing writer calls through a promise chain and rechecking `poisoned` immediately before dispatch stops already-queued ordinary operations before they touch the network.
- **Lesson 3 (Typed Recovery Allowlist):** Replacing generic SQL escape hatches with fixed-SQL typed methods (`readControlState`, `recordAbortState`, `recordAwaitingConfirmation`, `rollback`) prevents arbitrary SQL from slipping past a poisoned writer.

## Entry 7 — 2026-12-28 — Phase R3D: Dynamic Eligibility Sets & Post-Commit Truthfulness
- **Lesson 1 (Exact ID Sets vs. Counts):** Checking `eligibleTotal === 21 + incoming` hides swaps where the count matches but the actual job IDs are wrong. Dynamic exact set comparison catches missing IDs, unexpected IDs, duplicates, and stale roles immediately.
- **Lesson 2 (Post-Commit Failure Semantics):** Once `COMMIT` succeeds, a subsequent backup or cache-purge failure MUST be recorded as `committed_incomplete`, never as a clean pre-commit rollback.

## Entry 8 — 2026-12-28 — Phase R3E: DBOPT-12 Action Regex, Additive Migrations & ON CONFLICT Limits
- **Lesson 1 (Shared Regex Drift):** The digit-rejecting regex `^[a-z_/-]{1,80}$` existed in three places (`catalogueUsagePostgres.ts`, `catalogueAlertEndpoint.ts`, and `202612030001_catalogue_usage_ledger.sql`). Always test TypeScript and SQL contracts together.
- **Lesson 2 (`ON CONFLICT DO NOTHING` Limit):** A partial first report (`partial=true`) followed by a complete report (`partial=false`) with the same `request_id` raises `USAGE_ID_CONFLICT` — idempotent insert-only ledgers cannot reconcile incomplete first reports without explicit schema changes.
- **Lesson 3 (Reader Sealing):** Calling `reader.seal()` when `waitForSettled()` starts prevents late queries from silently executing after the final usage snapshot is taken.

## Entry 9 — 2026-12-28 — Phase R3F: Append-Only Archives, CAS Transitions & Least-Privilege Roles
- **Lesson 1 (SQLite Immutability):** `BEFORE UPDATE`/`BEFORE DELETE` triggers calling `RAISE(ABORT, ...)` combined with `UNIQUE` constraints on `authorization_id`, `recovery_run_id`, and `prior_run_id` protect control history from accidental overwrites or replays.
- **Lesson 2 (Reservation Floor Conflict):** `BATCH_WRITE_RESERVATION = 4000` exceeds `ordinaryAvailableWrites = 460` for `shared`/`prep` control operations; single-statement control writes must stay on `statementEnvelope()`, while source-specific ceilings (`9000`–`9500 W`) fit bounded batch reservations.
- **Lesson 3 (Custom Roles vs. JWT Issuance):** Creating `NOLOGIN NOINHERIT` roles with RPC-only `EXECUTE` grants enforces strict DB least privilege in PGlite, while Supabase Auth JWT mapping remains a separate hosted verification step.

## Entry 10 — 2026-12-28 — Phase R3G: Origin Auth, Bounded Rate Limiting & Stage A Closure
- **Lesson 1 (Bypass Removal):** A client-side oversized-query fallback that `POST`s straight to the origin silently bypasses gateway auth, rate limits, and caching. Always fail closed at the gateway boundary (`CATALOGUE_QUERY_TOO_LARGE`).
- **Lesson 2 (Expiry-First Rate Limit Capacity):** Never clear all active rate-limit buckets when hitting capacity (that lets an attacker reset throttles by flooding fake IPs). Prune only expired entries, then fail closed.
- **Lesson 3 (Constant-Time Rotation):** Supporting `current` + `next` origin secrets with XOR-accumulating byte comparison enables zero-downtime secret rotation without timing side channels.

## Entry 11 — 2026-12-28 — Phase R4A: Portable Edge Cores & Breaker-Before-Cache Order
- **Lesson 1 (Check Order Matters):** A usage circuit breaker or blocked-client check placed *after* cache lookup lets throttled callers or tripped ceilings keep serving cached data. Peek rate limits and verify the circuit breaker *before* cache hits and flight joining, and charge origin-op slots only when a new origin fetch actually starts.
- **Lesson 2 (Parallel Frontend/Backend Safety):** Keeping frontend redesign strictly on `frontend/redesign` and backend/edge work on `recovery/post-688a58b` prevents merge conflicts and protects approved UI designs.

## Entry 12 — 2026-12-28 — Phase R4B: Sharded V2 R2 Fallback & Streaming Gunzip Safety
- **Lesson 1 (Bounded Streaming Decompression):** Never decompress untrusted or corrupted gzip payloads into an unbounded buffer before checking size. Stream through `DecompressionStream("gzip")` with a strict byte counter that cancels the reader mid-stream on overflow to defeat gzip bombs.
- **Lesson 2 (Read-Back & Conditional Promotion):** Object storage (R2) does not provide multi-object transactions. Write immutable generation-prefixed shards first, read back and verify SHA-256 + JSON integrity, write the manifest only after all shards pass, and promote `active.json` with ETag-guarded conditional `put` so the previous valid generation survives any failure or concurrent write.
- **Lesson 3 (Truthful Emergency Mode):** When fallback cannot safely run expensive filters (free-text search, location, work mode, experience, posted date), return `503 EMERGENCY_FALLBACK_LIMITED` with `Retry-After` and `Cache-Control: no-store` rather than misleading empty `200` results.

## Entry 13 — 2026-12-28 — Phase R4C: Wiring Modules Into the Real Runtime & Metafile Audits
- **Lesson 1 (Tests Must Prove Real Reachability):** Unit tests that import a module directly prove the module works, not that the production entrypoint uses it. Inspecting `esbuild --metafile` and testing `createCloudflareWorker()` with only `env.CATALOGUE_ARCHIVE` caught transitive imports and proved the real R2, breaker, and ops paths are reachable.
- **Lesson 2 (Eliminate Security Divergence):** Having Vercel's `catalogueProxy.ts` delegate directly to `catalogueGatewayCore.ts` ensures both platforms enforce the exact same validation, rate limiting, breaker-before-cache order, origin auth, and sanitization rules.

## Entry 14 — 2026-12-28 — Phase R5A: Zero-SDK Discovery, Decoupled Constants & Internal Dispatch
- **Lesson 1 (Extract Shared Constants Early):** Three constants and one type imported from `day1RecoveryControl.ts` pulled 44.5 KB of Day 1 recovery code into the public Worker bundle. Moving them to `catalogueUsageConstants.ts` removed all three transitive modules instantly.
- **Lesson 2 (Never Trust Content-Length Alone):** Check declared `Content-Length` to reject huge payloads early, then still read the stream in bounded chunks and call `reader.cancel()` mid-stream when `total > maxBytes`.
- **Lesson 3 (Internal Dispatch Over Self-Fetch):** Invoking `handleCatalogue()` directly in-process eliminates external subrequests, prevents SSRF via strict action allowlists, and preserves `EMERGENCY_FALLBACK_LIMITED` without triggering global outage backoff for client-specific `400`/`429` errors.

## Entry 15 — 2026-12-28 — Phase R5B: Dependency-Free Edge MCP & Conditional Immutable R2 Writes
- **Lesson 1 (Zero-Dependency Validation Beats Pulling Zod to the Edge):** Replacing the `src/mcp/catalogue.ts` import in `internalCatalogueDispatch.ts` with a 150-line `edgeErrors.ts` module removed `zod`, `node:crypto`, and `@modelcontextprotocol/server` from the Worker bundle completely.
- **Lesson 2 (Head-Before-Put Is Not Atomic):** Checking `head(manifestKey)` alone leaves a TOCTOU race for two concurrent publishers using the same generation ID. Passing `onlyIf: { etagDoesNotMatch: "*" }` on immutable shard writes guarantees only one publisher succeeds.
- **Lesson 3 (Real `workerd`/Miniflare Testing):** Bundling with `esbuild`/`wrangler --dry-run` proves syntax, whereas executing the bundle inside real `Miniflare` (`workerd`) verifies Web Standard APIs, bindings, and headers in the actual edge runtime.

## Entry 16 — 2026-12-28 — R5B Final Closure: Official MCP SDK vs Real `workerd` & Fail-Closed Defaults
- **Lesson 1 (Never Leave Fallback CDN Caching Enabled):** Even a 30-second public CDN header on emergency fallback responses can bypass blocked-client checks, usage circuit breakers, and emergency restrictions. Removing `cdn-cache-control` from fallback responses guarantees `Cache-Control: no-store` on both Cloudflare Workers and Vercel.
- **Lesson 2 (Default Security Gates ON in Staging/Prod):** Defaulting `requireUsageEvidence` to `true` when `CAREERRADAR_CF_ENV` is `staging` or `production` ensures a missing env var cannot silently disable mandatory budget protection.
- **Lesson 3 (Official SDK Interoperability Proof):** Running `@modelcontextprotocol/client` (`StreamableHTTPClientTransport`) directly over HTTP against `wrangler dev --local` (`workerd`) proves real protocol interoperability end-to-end without mocks between client and runtime.

## Entry 17 — 2026-12-28 — R5C Preflight: Cross-Platform Fail-Closed Parity & Ambiguous R2 Promotion
- **Lesson 1 (Audit Both Platform Adapters):** Hardening `cloudflareWorker.ts` for mandatory usage evidence without also checking `catalogueProxy.ts` left Vercel `preview`/`production` dependent on env flags. Both adapters now default `requireUsageEvidence=true` in protected environments.
- **Lesson 2 (Ambiguous Pointer Promotion):** If an R2 `put(active.json, ..., { onlyIf })` throws a transport error, the storage layer may or may not have applied the write. Surface it explicitly as `AMBIGUOUS_PROMOTION` (503) so operators inspect `active.json` instead of blindly retrying.
- **Lesson 3 (Edge-First Validation Parity With SQL):** Comparing `oauthRouter.ts` directly against `supabase/migrations/202611280001_mcp_connections.sql` caught optional vs required `code_challenge_method = "S256"`, saving wasted RPC calls on malformed authorize requests.

## Entry 18 — 2026-12-28 — R5C Hosted Staging Verification & Real Cloudflare CPU Evidence
- **Lesson 1 (Never Rely on `NODE_ENV=test` for Security Defaults):** Removing the `NODE_ENV !== "test"` fallback in `server/catalogueProxy.ts` guarantees mandatory usage evidence cannot be bypassed on Vercel by a misconfigured environment variable. Tests now opt out explicitly via code-level `{ requireUsageEvidence: false }`.
- **Lesson 2 (Real Hosted CPU Beats Local Estimates):** Cloudflare Workers Observability Telemetry (`workers/observability/telemetry/query`) showed exact server-side CPU: cold healthy MCP search (`2 / 3 / 3 ms`) and cold emergency R2 job detail (`5 / 6 / 7 ms`) both comfortably passed the 10 ms Free CPU target, while cold emergency R2 listing (`9 / 15 / 18 ms`) exceeded 10 ms (soft-succeeded `ok`) due to cold manifest validation (104 entries) + `DecompressionStream` + HMAC cursor signing.
- **Lesson 3 (Fail-Closed Origin Headers & Resource Prefix Isolation):** A mismatched staging origin header (`x-catalogue-origin-secret` vs `ORIGIN_AUTH_HEADER = x-careerradar-origin-key`) immediately triggered safe emergency R2 fallback during the first pass, proving fail-safe degradation. Scoping `CATALOGUE_PRIVATE_R2` to `r5c-staging/` physically protected all 502 existing staging objects.

## Entry 19 — 2026-12-28 — R5C-OPT: Evidence-Driven Edge CPU Optimization & Populated MCP Search
- **Lesson 1 (Always Assert Body Content, Not Just `isError: false`):** Checking only `isError: false` masked an empty `jobs: []` list caused by our staging mock returning `{ jobs }` instead of the real gateway contract `{ rows }`. Always assert row counts, IDs, filter accuracy, disjoint pagination, and redaction.
- **Lesson 2 (Cut Redundant Crypto & Allocations Before Compromising Validation):** Zero-copy `sha256Hex` with a 256-entry hex LUT, direct `ReadableStream` decompression (no `Blob` copy), bounded HMAC `CryptoKey` + query-hash caches, skipping the duplicate manifest canonical-JSON re-hash *only* when `pointer.manifestSha256` already cryptographically matched raw bytes, and early-exit freshness checking cut hosted cold emergency R2 listing CPU from `9/15/18 ms` to `4/5/9 ms` (`3x` faster median) while preserving every integrity, freshness, checksum, and redaction guarantee.
- **Lesson 3 (Pinpoint Cold Spikes With Per-Request Deltas):** Logging `internalInvocationsDelta` alongside timestamp-ordered events proved the `11 ms` SDK spike was `careerradar_search_jobs` (first cold gateway + upstream call in isolate), NOT initialization. Caching the synthetic fixture template and optimizing the gateway brought the full SDK session down to `0/1/9 ms`.

## Entry 20 — 2026-12-28 — R6A: Cursor Boundary Ordering, Pointer Hash Hardening & Recovery Runner Wiring
- **Lesson 1 (Check Cursor `afterId` Before Per-Row Freshness Skips):** When `action=jobs` checked row freshness before flipping `foundAfter`, an individually expired boundary row (`afterId`) could drop the entire rest of the page. Always advance the cursor boundary first, then skip expired rows so expired items are never returned while remaining fresh rows paginate cleanly.
- **Lesson 2 (Never Treat Falsy Hash Strings as Absent):** `if (pointer.manifestSha256)` silently skipped raw-byte verification on `""`. Checking `pointer.manifestSha256 !== undefined` and validating against `/^[a-f0-9]{64}$/` closes that gap fail-closed.
- **Lesson 3 (Separate Commit Ambiguity From Rollback & `committed_incomplete`):** `day1RecoveryRunner.ts` models `ambiguous_commit` (never retry, never claim rollback, record partial/unknown usage), `committed_incomplete` (confirmed commit + failed post-commit publication/usage), and pre-commit rollback (`confirmed` vs `unconfirmed`) as strictly distinct outcomes, keeping `kill_switch=1` throughout.

## Entry 21 — 2026-12-28 — R6B-INSPECT: Local `EXPLAIN QUERY PLAN` & Dependency Exposure Triage
- **Lesson 1 (Validate Inspection SQL Offline Before Live Reads):** Running `EXPLAIN QUERY PLAN` against `catalogue/schema.sql` caught wrong column assumptions (`name`/`status`/`last_checked_at` on `catalogue_sources`), missing `public_jobs` before Day 1 schema apply, and that even covering-index `COUNT(*)` on `catalogue_jobs` bills 1 row read per matching entry in libSQL.
- **Lesson 2 (Trace Advisories to Root Package & Runtime Bundle):** All 5 production `npm audit` findings stem from a single transitive tree (`@vercel/blob@2.9.0`), with zero reachability in the Cloudflare Worker bundle, Windows-only `cross-spawn`, and safe `zod@4.6.7` already used at top level. Always separate runtime exposure from raw advisory counts before upgrading majors.

## Entry 22 — 2026-12-28 — R6B-INSPECT Live Turso Read-Only Verification (`162 R / 0 W`)
- **Lesson 1 (Always Decode JWT Scope Claims Before Connecting):** Offline JWT decoding caught an accidental `a="rw"` token before any network call; switching to a true `a="ro"` token enforced immutability at the database boundary.
- **Lesson 2 (Use Maintained State Rows Instead of Full-Table Counts):** Reading the single `public_catalogue_state` row (`1` read, `0` writes) confirmed exact live public state (`21` jobs, `1` company `10a Labs`, generation `93573a7c...`) without scanning `public_jobs` or `catalogue_jobs`.
- **Lesson 3 (Confirm Historical Expectations Against Live Evidence):** Live `catalogue_day1_control` confirmed `kill_switch=1`, `status="aborted"`, `rolledBack=1`, `run_id="day1-2026-12-04T09-38-58-963Z"`, `errors=["UNKNOWN_USAGE_HARD_STOP"]`, and `catalogue_day1_control_archive` absent — matching our reconstructed R6A transition contract verbatim.

## Entry 23 — 2026-12-28 — R6B-INSPECT Closure: Manual Schema Drift, Prune Window & Token `rid` Safety
- **Lesson 1 (Never Trust `schema_migrations` Alone):** `schema_migrations` stopped at `202612020001`, yet `202612030001`'s RPCs and tables were already live manually. Re-running `202612030001` after `202612110001` would silently revert the digit-accepting regex. Always inspect actual `pg_proc` and `pg_roles` state before applying migrations.
- **Lesson 2 (Audit Hidden Retention / Pruning Side Effects):** `record_catalogue_usage` prunes events where `month < now() - 1 month` on the first daily write — safe for `2026-12` during January 2027, but `2026-12` detail rows become eligible for deletion starting `2027-02-01` unless archived read-only first.
- **Lesson 3 (Shared Rotation IDs Can Break Production):** Both temporary Turso tokens shared the database's `rid` (`293304f1...`), so running a blanket `turso db tokens invalidate` would revoke production's live token too. Always inspect rotation scope before revoking.

## Entry 24 — 2026-12-29 — R6B-LOCAL: Ambiguous-Commit Status Preservation, Pre-COMMIT Checks & `PUBLIC` ACL Audits
- **Lesson 1 (Post-Ambiguity Catch Blocks Must Never Downgrade Status):** When a network drop occurred during `COMMIT`, `meteredCatalogueWriter` kept `inTransaction = true` and `lastCommitStatus = "ambiguous"`. Calling `recordControlState` over that session threw `RECOVERY_CONTROL_FORBIDDEN_IN_TRANSACTION`, and `runDay1RecoveryFlow`'s outer `catch` overwrote `ambiguous_commit` with `aborted`! Guarding `if (writer.inTransaction) return;` and `if (result.status !== "ambiguous_commit")` preserves truthful ambiguity forever.
- **Lesson 2 (Validate Eligibility & Membership Hash Before `COMMIT`, Not After):** Running `assertFreshnessWindow`, `verifyExactEligibilitySet`, and `computeMembershipHash` *inside* `inTransaction` before `COMMIT` rolls back stale or wrong-ID catalogues cleanly before they ever become visible.
- **Lesson 3 (Inspect `grantee = 0` via `aclexplode` for True `PUBLIC` ACLs):** `202612030001` revoked table grants from `anon, authenticated` but omitted `PUBLIC`. Using `LEFT JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner)))` exposes `grantee = 0` (`PUBLIC`) reliably without triggering role-lookup errors.
- **Lesson 4 (Injected `fetcher` Beats `globalThis.fetch` Swapping):** Adding optional `fetcher = fetch` to `meteredCatalogueWriter` eliminates global fetch races across concurrent isolated tests and cleanly separates `readToken` (preflight) from `writeToken` (recovery writer).

## Entry 25 — 2026-12-29 — R6B-PRECHECK Closure: Evidence Completeness, Cross-Month Checks & Transactional DDL
- **Lesson 1 ("Query Ran" Is Not "Backup Stored"):** Confirming a SELECT export returned 79 rows does not establish durable backup retention. Keep the migration gate `BLOCKED` until the files and the original `record_catalogue_usage` rollback DDL are stored privately outside Supabase with verified checksums.
- **Lesson 2 (Audit Cross-Month Rollover Conditions Early):** `validateRecoveryUsageEvidence()` checks `HISTORICAL_PARTIAL_REQUEST_ID` inside `expectedMonth`. Under Option C2 (January 2027), historical Dec 4 evidence lives in `2026-12`, not `2027-01` — separating `historicalEvidenceMonth` from `currentBillingMonth` prevents a guaranteed Jan 1 preflight rejection.
- **Lesson 3 (Wrap Manual Migration Runs in `BEGIN; ... COMMIT;`):** None of the 3 pending `.sql` files include explicit transaction wrappers; PostgreSQL supports transactional DDL for `CREATE OR REPLACE FUNCTION`, `CREATE ROLE`, `GRANT`, `REVOKE`, and `NOTIFY pgrst`, so wrapping each migration makes partial failures impossible.

## Entry 26 — 2026-12-29 — R6B-PRECHECK Owner Confirmation: DDL Rollback vs. Independent Data Backups
- **Lesson:** When a migration only replaces a function, adds a read-only RPC, and creates unused `NOLOGIN NOINHERIT` roles, **DDL rollback** is completely achievable on free-tier Postgres without paid PITR/backups by keeping the exact pre-migration `pg_get_functiondef` output and using `BEGIN; ... COMMIT;`. That does **not** substitute for an independent data backup — keep backup retention explicitly labeled `NOT VERIFIED` and track retention deadlines (`2027-02-01` auto-prune).

## Entry 27 — 2026-12-31 — R6B-MIGRATE: Never Share Production DB Secrets Just to Run 3 SQL Files
- **Lesson:** When a cloud workspace lacks direct DB tooling (`supabase` CLI / `psql` / plugin), delivering PGlite-verified, transaction-wrapped (`BEGIN;...COMMIT;`) SQL Editor blocks keeps database credentials off the VM and chat, avoids unnecessary installs, and preserves an exact audit trail while tracking `PROD` truthfully as not yet executed.

## Entry 28 — 2026-12-31 — R6B-MIGRATE Live Verification: Supabase Administrative Role Memberships
- **Lesson (PGlite vs. Managed Supabase):** In disposable PGlite, newly created `NOLOGIN NOINHERIT` roles report `membership_count = 0`. On live Supabase, `supabase_admin` automatically records `member=postgres`, `grantor=supabase_admin`, `admin_option=true` (`membership_count = 1`) for every new role. Never blindly assume `membership_count = 0` or revoke administrative memberships during audits/rollbacks — inspect exact `(member, grantor, admin_option)` rows first.

## Entry 29 — 2026-12-31 — R6C Local Recovery Wiring: Cross-Month Validation & Outer-Tx Reuse
- **Lesson 1 (Separate Historical Evidence Month From Billing Month):** `validateCrossMonthRecoveryEvidence` checks Dec 4 partial evidence in `2026-12` and validates `2027-01` separately (`requireHistoricalPartial: false`), while `validateBillingBaseline` requires explicit `quotaResetConfirmed: true` plus a `2027-01+` observation timestamp so a quota reset is never assumed.
- **Lesson 2 (Never Split an Outer `BEGIN IMMEDIATE` Transaction):** Wrapping `ctx.tx` in a `HotWriter` adapter whose inner `transaction()` returns no-op `commit`/`rollback` lets `incrementalCatalogue.ts` execute inside a single atomic recovery transaction.













