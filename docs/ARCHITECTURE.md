# ARCHITECTURE.md — Surviving vs. Historical Target Architecture

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** Documents both the **actual surviving code** at `688a58bda1a7bc49d0dcc06a061437c3eed95bf9` and the **historical target architecture** reported before the SSD failure (missing from GitHub).

## 1. Current Surviving Architecture (`688a58b`)

- **Frontend:** React 18, Vite 6, TypeScript (`src/ui/`, 123 files).
- **Hosting & Serverless APIs:** Vercel (`vercel.json`, region `bom1` Mumbai) serving static SPA `dist/` plus 5 Node serverless bundles built by `scripts/build-api.mjs`:
  - `api/catalogue.mjs` (public catalogue proxy + CDN cache + fallback)
  - `api/assistant.mjs` (remote MCP + OAuth 2.1 + PKCE via `@modelcontextprotocol/server` 2.4.0)
  - `api/catalogue-purge.mjs` (cache tag invalidation)
  - `api/catalogue-alerts.mjs` (operational alert webhook)
  - `api/catalogue-usage.mjs` (usage reporting endpoint)
- **Authentication:** Clerk (`@clerk/react`, `@clerk/backend`) paired with Supabase identity mapping and RLS.
- **Private Account Data & Ledger:** Supabase Postgres (29 migrations in `supabase/migrations/`, 6 Edge Functions in `supabase/functions/`):
  - Candidate profiles, onboarding resume state, private PDF storage (`manage-resume`).
  - Application-link unlock entitlements (`202611260001_application_access.sql`).
  - MCP OAuth clients, grants, hashed tokens, and pilot rate counters (`202611280001_mcp_connections.sql`).
  - Catalogue usage ledger (`202612030001_catalogue_usage_ledger.sql`).
- **Job Catalogue DB:** Turso/libSQL (`@libsql/client` 0.18.0), 4 migrations in `catalogue/migrations/`, read budget <= 100 rows/request target, 72h public freshness window.
- **Backups & Fallback:** Single-snapshot private S3-compatible / Cloudflare R2 backup & restore scripts (`server/catalogueFallback.ts`, `scripts/backup-hot-catalogue.mts`, `scripts/store-hot-backup.mts`, `scripts/restore-hot-backup.mts`).
- **Operational Alerts:** Telegram alerts (`catalogue/usage-alerts.md`).

## 2. Historical Target Architecture (MISSING from `688a58b`)

Reported locally before SSD failure — to be reconstructed in dependency order (see `docs/RECOVERY-PLAN.md`):

- **Edge Runtime:** Cloudflare Workers with Static Assets (`wrangler.jsonc` + Worker entrypoint).
  - Shared Cloudflare account with **Zipora** — Zipora must never be disrupted.
  - Worker-first routing for APIs, MCP, OAuth, and discovery endpoints.
  - Portable `Request`/`Response` API cores shared with Vercel adapters.
  - Historical Free-tier planning limits (verify current limits before deploy): 100,000 dynamic req/day shared at account level, 10 ms CPU/invocation, 128 MB memory. Proposed internal CareerRadar budget: 50,000 req/day (not implemented).
- **Origin Auth & Caching:**
  - Origin authentication, canonical cache keys, removal of direct-origin bypass.
  - HMAC-signed cursors with stable server-only signing secrets.
  - Freshness-bounded cache lifetimes (no stale responses beyond approved freshness).
  - Usage circuit breaker checked **before** cache hits.
  - Trusted Cloudflare client IP handling.
- **Sharded V2 R2 Fallback Catalogue:**
  - Separate listing, detail, company, lookup, and search shards.
  - Versioned snapshot publication and checksum verification.
  - Bounded memory and streaming decompression.
  - Emergency limited browsing mode when advanced filtering cannot safely execute.
  - Zero public application-link leakage.
- **Lightweight Edge MCP & OAuth:**
  - Preserve 4 tools: `careerradar_status`, `search_jobs`, `get_job`, `get_company`.
  - Preserve OAuth 2.1, PKCE, token revocation, and private-link protection.
  - Lightweight discovery & OAuth routes without loading full MCP SDK.
  - Dependency-free edge MCP protocol (keep official SDK for Node/stdio compatibility).
  - Internal catalogue dispatch (no Worker self-fetch).
  - Remove unnecessary direct Turso credentials from remote MCP.
  - Support remote empty search arguments.
  - IPv4 & IPv6 `/64` normalization, bounded rate-limit storage with expiry-first cleanup, fail closed instead of resetting active counters.
  - Streaming body limits: 64 KiB MCP, 16 KiB OAuth; strict UTF-8/JSON/argument validation; reject unsupported batch requests.

## 3. Historical Reference Metrics (NOT Current Verification)

- Historical Worker dry-run bundle: ~`255.36 KiB` (`56.23 KiB` gzip).
- Historical hosted staging probes: 37/37 functional probes, 21 correlated CPU samples (median 2 ms, max 9 ms).
- Historical private R2 archive: 272,227 jobs, 20,513 companies, 15,142 sources (~685.82 MB, checksum and restore verified).

## 4. Open Comparison Summary

| Layer | Surviving (`688a58b`) | Current Recovery Branch (R5B) | Historical Target (`d183807`) |
| --- | --- | --- | --- |
| Hosting / API | Vercel Node serverless (`bom1`) | Cloudflare Worker (`wrangler.jsonc`) + Vercel adapter (NOT deployed) | Cloudflare Workers + Static Assets |
| API Core | Node `(req, res)` handlers | Shared `catalogueGatewayCore.ts`, `catalogueOpsCore.ts`, `assistantCore.ts` | Portable `Request`/`Response` cores |
| R2 Fallback | Single gzip snapshot | Sharded V2 via `adaptCloudflareR2Bucket()` (conditional immutable shards) | Sharded V2 (list/detail/company/lookup/search) |
| MCP Protocol | `@modelcontextprotocol/server` 2.4.0 | Dependency-free `edgeProtocol.ts` (4 tools, zero SDK/zod) + SDK for Node/stdio | Dependency-free edge MCP + SDK for stdio |
| MCP -> Catalogue | Separate HTTP/Turso path | `internalCatalogueDispatch.ts` wired into Worker (zero self-fetch) | Internal dispatch (no self-fetch) |
| Rate Limiting | DB pilot counters + origin allowlist | Edge IPv4/IPv6 `/64` + bounded store (2,048 max, fail closed) | Edge IPv4/IPv6 `/64` + bounded store, fail closed |
| Body Limits | Partial check in `api/assistant.mjs` | Streaming 64 KiB MCP / 16 KiB OAuth + 4 KiB usage / 16 KiB alerts | Streaming 64 KiB MCP / 16 KiB OAuth |

