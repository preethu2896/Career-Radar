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

