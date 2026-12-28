# R3A — DBOPT-05 & DBOPT-09/10/11 Technical Audit and Implementation Plan

> **PLANNING CHECKPOINT (Phase R3A, 2026-12-28).** Branch: `recovery/post-688a58b`.
> **NO application source code was modified.** Awaiting explicit owner approval before starting **R3B**.
>
> **Note:** Historical observations (e.g., 46 Dec events / 8,581 reads / 4,694 Day 1 lower bound / 47/70 checklist) are recorded as historical owner-supplied evidence, NOT current live verification.

## 1. Surviving Code Audit (`aa0c3b9` / code identical to `688a58b`)

| Module | Current Responsibility | Surviving Safety | Exact Gaps / Bugs Found | Existing Tests |
| --- | --- | --- | --- | --- |
| `supabase/functions/_shared/catalogueWriteTransport.ts` | Metered libSQL `/v2/pipeline` read/write adapter (`meteredCatalogueWriter`) | Host allowlist, safe error code regex, `null`/negative counter rejection, no retries | No `MAX_BATCH_SIZE=25` / `MAX_BATCH_BYTES=1_000_000`; no FIFO mutex; no writer poisoning after ambiguous failure; `measurementKnown = knownBefore` (line 100) can clear an earlier failure on overlap; `close()` unguarded | `tests/catalogueWriteTransport.test.ts` |
| `supabase/functions/_shared/catalogueRunBudget.ts` | `DAY1`, `Day1Budget`, `statementEnvelope`, `guardedWriter` | Hard stop before reserve breach, blocks unreviewed SQL & `catalogue_jobs` scans, `UNKNOWN_USAGE_HARD_STOP`, emergency prep reserve | `guardedWriter.batch` loops 1-by-1 HTTP calls (lines 215–219); no `splitBoundedChunks`, no `inTransaction`, no `1200/4000` batch reservation, no `beforeBatch` / `beforeCommit` hooks, no `isAborted` check | `tests/catalogueRunBudget.test.ts` |
| `supabase/functions/_shared/incrementalCatalogue.ts` | Incremental schema, ingest, delta queue, finalize, purge outbox, source claiming | 5,000 `LAUNCH_CAP`, source-level freshness, 2-miss closure rule | Line 54 batches **50** statements with no byte limit (`i += 50`) | `tests/incrementalCatalogue.test.ts` |
| `supabase/functions/_shared/catalogueHttpReader.ts` | Read-only `/v2/pipeline` HTTP transport (`meteredCatalogueReader`) | `SELECT/WITH/EXPLAIN` check, 20s timeout | Line 47–48/88 `measurementKnown = knownBefore` lets overlapping success clear earlier failure; line 83 `Number(result.rows_read)` accepts `null` as `0`; no `inFlight` / `pending` settlement tracking | Covered indirectly by `catalogueReadModel.test.ts` / `catalogueSharedReads.test.ts` |
| `supabase/functions/_shared/catalogueUsageReporter.ts` | `reportOriginUsage`, `queueOriginUsage` (3 retries + `EdgeRuntime.waitUntil`) | Idempotent `requestId`, HTTPS check | Missing `queueSettledOriginUsage` that waits for outstanding reader requests to settle | `tests/catalogueUsageReporter.test.ts` |
| `supabase/functions/catalogue/index.ts` | Public read Edge Function | `blockedUntil` circuit, `PublicCatalogueFlights` dedup, CORS/visibility | Calls `queueOriginUsage` (lines 98, 131, 183, 202) immediately without settling in-flight readers or preserving permanent unknown-counter latch | `tests/catalogueCors.test.ts`, `tests/catalogueVisibility.test.ts` |
| `server/catalogueUsagePostgres.ts` | Sends usage events to Supabase `record_catalogue_usage` RPC | HTTPS check, baseline/cap validation, alert ack | Line 42 regex `/^[a-z_/-]{1,80}$/` rejects digits (`day1_manual` -> `"other"`). **Deferred to R3E (`DBOPT-12`).** | `tests/catalogueUsagePostgres.test.ts` |
| `supabase/migrations/202612030001_catalogue_usage_ledger.sql` | Private Supabase usage ledger tables & RPC | RLS/idempotency/`USAGE_ID_CONFLICT` | Line 16 `p_action !~ '^[a-z_/-]{1,80}$'` rejects digits. **Deferred to R3E (`DBOPT-12`).** | `tests/catalogueUsagePostgres.test.ts` |
| `scripts/day1-manual.mts` | Manual 3-source Day 1 execution script | Explicit flag, approval check, `catalogue_day1_control` kill-switch gate, SQLite mirror | Hardcoded Windows paths (lines 14–15), no `SIGINT`/`SIGTERM` handlers, sequential `db.batch`, no `beforeBatch`/`beforeCommit` hooks | None directly |
| `catalogue/day1-approval.json` | Static approval policy (3 IDs, 13k R / 32.5k W, 5k cap, schedules off) | `scheduleApproved: false`, `day2Approved: false` | Historical budget only — do not modify without approval | Checked manually |

## 2. Historical vs. Surviving Contracts

### R3B — `DBOPT-05`: Bounded Transactional Batching & Budget Safety
- Constants: `MAX_BATCH_SIZE = 25` statements, `MAX_BATCH_BYTES = 1_000_000` bytes (UTF-8 serialized JSON payload).
- Conservative reservation per bounded batch: **1,200 reads / 4,000 writes** (or higher if single statement envelope requires it) checked **before** dispatch.
- Charge exact provider-reported per-statement `rows_read` and `rows_written`; never coerce missing/`null`/`undefined` counters to `0`.
- Helpers to implement:
  - `splitBoundedChunks(statements, { maxSize: 25, maxBytes: 1_000_000 })` (rejects any single statement > `MAX_BATCH_BYTES`).
  - `inTransaction(db, fn, hooks)` wrapping `BEGIN IMMEDIATE` -> `beforeBatch` -> bounded chunks -> `beforeCommit` -> `COMMIT`, with explicit `ROLLBACK` on error.
  - `isAborted()` check inside hooks and before every batch/commit.
- **Known unavoidable limitation:** An external kill-switch write can be blocked while a `BEGIN IMMEDIATE` transaction holds SQLite's writer lock. An in-flight `COMMIT` also has an unavoidable ambiguity window — never claim instant external cancellation or guaranteed rollback after an ambiguous commit response.

### R3C — `DBOPT-09/10/11`: Usage Accounting & Unknown-Counter Failure Safety
- **Reader (`catalogueHttpReader.ts` + `catalogueUsageReporter.ts` + `catalogue/index.ts`):**
  - Monotonic unknown-counter latch (`measurementKnown` can transition `true -> false` permanently for the reader instance, **never** `false -> true`).
  - Reject `result.rows_read == null` before `Number(...)` conversion.
  - Track `inFlight` counter and `pending` promises; `waitForSettled()` resolves only after all in-flight statements settle.
  - `queueSettledOriginUsage(getEvent, waitForSettled, env)` records final settled usage through `EdgeRuntime.waitUntil` (or returns promise in Node).
- **Writer (`catalogueWriteTransport.ts`):**
  - FIFO promise-chain queue serializing all requests on the adapter.
  - Poison writer immediately on unknown/ambiguous failure (`poisoned = true`, preserving `firstFailure` safe code/kind).
  - After poisoning, reject all ordinary writes/batches/transactions; permit **only** explicit `ROLLBACK` (if transaction open) and safe recovery-control ops explicitly opted in.
  - Never report rollback succeeded unless the provider returns `ok` for `ROLLBACK`.
  - Distinguish `complete` / `partial` / `unknown` usage explicitly.

## 3. Flow Diagrams

### Bounded Batch Transaction (R3B)
`caller -> inTransaction()`
`  -> check isAborted() + reserve(BEGIN)`
`  -> BEGIN IMMEDIATE`
`  -> for each chunk in splitBoundedChunks(ss, 25, 1MB):`
`       -> beforeBatch() [isAborted + safety gate]`
`       -> reserve(1200 R, 4000 W)`
`       -> raw.batch(chunk) [FIFO, no retry]`
`       -> charge(exact rows_read, exact rows_written)`
`       -> if measurementKnown == false -> poison + throw`
`  -> beforeCommit() [isAborted + safety gate]`
`  -> COMMIT [mark commitInFlight; failure = ambiguous]`
`  -> on error (not committed): attempt explicit ROLLBACK, report exact outcome`

### Concurrent Reader Settlement (R3C)
`request -> db = meteredCatalogueReader(...)`
`  -> stmt 1..N increment inFlight, push to pending`
`  -> any null counter / HTTP error / timeout sets measurementKnown = false (LATCHED)`
`  -> overlapping success CANNOT flip measurementKnown back to true`
`  -> finally: queueSettledOriginUsage awaits all pending -> emits complete | partial | unknown`

## 4. Proposed Implementation Sequence

1. **R3B (`DBOPT-05`)**: `catalogueWriteTransport.ts` (batch size/byte validation), `catalogueRunBudget.ts` (`splitBoundedChunks`, `inTransaction`, `beforeBatch`/`beforeCommit`, `isAborted`, `1200/4000` batch reservation), `incrementalCatalogue.ts` (replace line 54 `50` with bounded chunks), unit tests.
2. **R3C (`DBOPT-09/10/11`)**: `catalogueHttpReader.ts` (monotonic latch, `null` check, `inFlight`/`pending`), `catalogueWriteTransport.ts` (FIFO queue + poisoning + explicit rollback allowlist), `catalogueUsageReporter.ts` (`queueSettledOriginUsage`), `catalogue/index.ts` (settle before reporting), unit tests.
3. **R3D (`DBOPT-06`)**: Incremental pipeline simulation & fault-injection tests (partial batches, null counters, rollback proof, 2-miss closure).
4. **R3E (`DBOPT-12`)**: Action-name digit regex fix (`server/catalogueUsagePostgres.ts:42` + migration `202612110001_usage_action_digits.sql`) & revised recovery budgets (verify live migration state first).
5. **R3F (`DBOPT-13`)**: Append-only recovery auth & atomic control transitions (`202612120001`, `202612120002`).
6. **R3G (`DBOPT-08`)**: Origin auth, canonical cache keys, direct-origin bypass removal, bounded rate limit, usage circuit breaker.

*Note on ordering:* Implementing R3B's `inTransaction`/`splitBoundedChunks` and R3C's FIFO/poisoning together is tightly coupled in `catalogueWriteTransport.ts`; keeping them as sequential checkpoints R3B -> R3C minimizes diff size and review risk.

## 5. Planned Test Matrix (Isolated / Mocked Only)

- Statement count limit (`26` statements -> splits into `25 + 1`).
- Byte size limit (payload > `1,000,000` bytes splits; single stmt > 1 MB throws).
- Reservation (`1200/4000`) blocks dispatch before network call when ceiling would be exceeded.
- Actual provider counter charging updates cumulative totals.
- Missing/`null`/`undefined` counters throw `COUNTER_UNAVAILABLE` and latch `measurementKnown = false`.
- Partial batch response (`results.length < sent`) throws & poisons writer.
- Transport/HTTP 429 failure performs zero retries & poisons writer.
- Transaction rollback fires on mid-batch error and does not fake success if rollback fails.
- Ambiguous `COMMIT` failure marks outcome ambiguous (no silent retry or false rollback claim).
- Concurrent reader settlement: overlapping success cannot reset earlier `measurementKnown = false`.
- Reader `inFlight`/`pending` waits until all outstanding statements settle before reporting.
- Writer FIFO ordering: concurrent calls execute strictly in submission order.
- Poisoned writer rejects subsequent ordinary writes while allowing explicit `ROLLBACK` / safe control op.
- `beforeBatch`, `beforeCommit`, and `isAborted()` halt before dispatch / before commit.
- No historical job deletion and no public application-link exposure.

## 6. Historical December Usage Evidence (Reference Only)

- December ledger reported **46 events**, **8,581 reads** total.
- Three Day 1 events recorded **815**, **3,683**, and **196** reads (lower bound **4,694 reads**).
- Exact missing provider consumption remains unknown.
- Action-name validation bug confirmed in surviving code (`^[a-z_/-]{1,80}$` rejects digits -> `day1_manual` logged as `"other"`). **Do not reconcile live ledger in R3A.**

## 7. Security & Advisory Notes

- Public repo: always inspect exact staged diff and scan for secrets before pushing.
- Existing 6 `npm audit` advisories (`cross-spawn`, transitive `zod` in `@vercel/blob`, dev `semver`) do **not** block pure TypeScript/Vitest reconstruction of R3B/R3C. Do not upgrade during R3A–R3C.
- Provider consumption during R3A: **0 reads, 0 writes, $0**.

## 8. Acceptance Criteria for R3B Approval

1. `splitBoundedChunks` enforces `MAX_BATCH_SIZE = 25` and `MAX_BATCH_BYTES = 1_000_000` (with single-statement overflow rejection).
2. `guardedWriter` reserves `1,200 R / 4,000 W` per bounded batch before dispatch and charges exact provider per-statement counters.
3. `inTransaction` supports `beforeBatch`, `beforeCommit`, and `isAborted()` hooks and explicitly documents lock/commit-ambiguity limits.
4. `incrementalCatalogue.ts` replaces the hardcoded `50`-statement slice with bounded chunks.
5. `day1-manual.mts` runner remains non-executable without explicit owner approval (do not run it).
6. All existing 87 test files (642 tests) + new isolated R3B tests pass under Node `v24.24.0`, `tsc --noEmit`, `api:build`, and `frontend:build` pass.
7. Clean staged diff, secret scan passed, pushed only to `recovery/post-688a58b`, remote SHA and Vercel build skip verified.

## 9. Missing Specs Requiring Owner Clarification

1. Exact original `beforeBatch` / `beforeCommit` callback signatures (if you want strict backward compatibility with any external script).
2. Exact list of safe recovery-control SQL statements allowed on a poisoned writer in R3C.
3. Whether `day1-manual.mts` should drop hardcoded Windows paths (`C:/Users/preet/...`) in favor of env/CLI flags during R3B.
