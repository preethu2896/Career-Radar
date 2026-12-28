# ADR-0002: Cloudflare Worker Architecture with Static Assets

- **Status:** Proposed (Reconstructed Phase R4A, 2026-12-28 — NOT deployed)
- **Date:** 2026-12-28
- **Branch:** `recovery/post-688a58b`
- **Related IDs:** `DBOPT-08`, `SEC-04`, `MCP-03`

## Context
CareerRadar targets Cloudflare Workers Free (historical planning limits: 100,000 dynamic req/day shared with **Zipora** on account `385`, 10 ms CPU/invocation, 128 MB memory) while preserving the existing Vercel deployment until an authorized migration.

## Decision
1. Extract the public catalogue gateway into a zero-Node-import portable `Request`/`Response` core (`server/catalogueGatewayCore.ts`).
2. Add a Cloudflare Worker entrypoint (`server/cloudflareWorker.ts`) with Static Assets (`env.ASSETS`), Worker-first routing for `/api/*`, `/mcp`, `/.well-known/*`, and `/oauth/*`, and SPA fallback strictly limited to non-file HTML navigations.
3. Enforce DBOPT-08 security in order: early validation -> trusted `cf-connecting-ip` blocked-client check -> usage circuit breaker (BEFORE cache hits) -> freshness-bounded cache -> request coalescing -> origin-op rate limit charge -> `x-careerradar-origin-key` header -> sanitized view / fallback.
4. Keep `wrangler.jsonc` non-deployed with distinct worker names (`careerradar-staging`, `careerradar-prod`) and private R2 binding placeholders (`CATALOGUE_ARCHIVE`) — preserving **Zipora** completely.

## Alternatives Considered
- **Run full Vercel Node handlers directly in Worker:** Rejected — ties edge routing to `node:http` and inflates bundle size.
- **Upgrade to Workers Paid / Redis WAF:** Rejected — violates free-first constraint.

## Consequences
- **Positive:** Portable core runs on Workers, Deno, and Vercel; static assets bypass dynamic Worker execution; Zipora remains untouched.
- **Negative / Trade-offs:** Per-isolate rate limiter is NOT globally distributed DDoS/WAF protection; shared Cloudflare account quota requires conservative internal budgeting.
- **Cost:** $0 (not deployed; no live resources created).
- **Rollback Plan:** Revert Phase R4A commit on `recovery/post-688a58b`.

## Verification Plan
- **Local isolated tests:** `tests/cloudflareWorkerR4A.test.ts` + `tests/catalogueFallbackV2R4B.test.ts` + Vite/esbuild Worker bundle measurement.
- **R4B Addition:** Sharded V2 private R2 fallback (`server/catalogueFallbackV2.ts`) integrated into `catalogueGatewayCore.ts` with separate bounded fallback cache and truthful `EMERGENCY_FALLBACK_LIMITED` responses. Note: Vercel `server/catalogueProxy.ts` still runs standalone (does not yet delegate to `catalogueGatewayCore.ts`).
- **Hosted staging / prod:** Deferred until lightweight edge MCP (R5A) + missing tooling (`wrangler`/`miniflare`/`deno`) + explicit owner approval.
