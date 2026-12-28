# DEPLOYMENT.md

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** Documents current deployment topology, safeguards, and promotion gates. **Preserve existing Vercel production and Zipora Cloudflare deployments until an approved migration.**

## 1. Current Production / Test Hosting (Vercel)

- **Repository:** `preethu2896/Career-Radar` (GitHub integration active).
- **Config:** `vercel.json` (Vite static SPA `dist/`, region `bom1` Mumbai, Node serverless APIs in `api/`).
- **Live test URL (per surviving `docs/vercel-deployment.md`):** `https://career-radar-eta.vercel.app`.
- **Recovery safeguard (set manually by owner, 2026-12-28):**
  - Vercel Project -> Settings -> Build and Deployment -> Ignored Build Step -> **Only build production**.
  - Verified manually after Phase R1B push: latest visible deployment remains December 4 (`688a58b`); no new preview deployment visible.
- **Note:** `vercel.json` does **not** currently contain a `git.deploymentEnabled` key; the safeguard lives in the Vercel dashboard.

## 2. Historical Cloudflare Staging (UNVERIFIED)

- Historical staging URL: `https://careerradar-staging.preethambhandary385.workers.dev`.
- **Do not assume this URL is healthy or accessible.**
- **Shared account rule:** CareerRadar and **Zipora** historically share the same Cloudflare account. Verify worker names, routes, bindings, and daily free-tier request headroom before any future staging deploy.
- No `wrangler.jsonc` or Worker entrypoint exists in surviving `688a58b`.

## 3. Manual Vercel Deployment Verification Check

After pushing commits to `recovery/post-688a58b`:
1. Open `https://vercel.com/preethams-projects-80ae80f5/career-radar/deployments`.
2. Confirm no new Preview Deployment was built for `recovery/post-688a58b` (or any entry is `Canceled` by Ignored Build Step).
3. Confirm the latest production deployment remains `688a58b` (Dec 4, 2026) unless the owner explicitly authorized a production release.

## 4. Promotion Rules

- Never push directly to `main` or merge `recovery/*` into `main` without explicit owner authorization.
- Never deploy to Cloudflare or Vercel production without explicit owner authorization.
- Never apply Supabase or Turso migrations without backup verification, staging check, and owner authorization.
- Never enable job collection schedules or disable the kill switch without Day 1 usage reconciliation and owner approval.

## 5. Phase R5C Hosted Staging Verification Plan (NOT Executed)

R5B (dependency-free edge MCP + internal dispatch) is now complete locally. Hosted staging (**R5C**) requires **explicit owner approval**:
- **Target staging Worker:** `careerradar-staging` (distinct from Zipora on shared Cloudflare account `385`).
- **Private R2 binding:** `CATALOGUE_ARCHIVE` bound to a dedicated private staging bucket (never sharing or modifying historical backups or Zipora objects).
- **Secrets (via `wrangler secret put` only after approval):** `CATALOGUE_ORIGIN_SECRET`, `CATALOGUE_FALLBACK_CURSOR_SECRET`, `CATALOGUE_ALERT_SECRET`, `CATALOGUE_CACHE_PURGE_SECRET`, `CATALOGUE_USAGE_SECRET`.
- **Fixtures & safety:** Synthetic fixtures only; `CAREERRADAR_MCP_ENABLED=false` initially; `Cache-Control: no-store` and `noindex` on staging; no public preview exposure.
- **Required probes & CPU evidence:**
  1. Genuinely cold healthy MCP search cache miss (correlated CF CPU ms vs 10 ms Free target).
  2. Genuinely cold emergency R2 V2 job-detail request (correlated CF CPU ms vs 10 ms Free target).
  3. Warm isolate latency, discovery/OAuth metadata, rate-limit & circuit-breaker fail-closed checks, and isolated official MCP SDK tool interactions.
- **Cleanup & rollback:** Delete temporary staging credentials/synthetic objects after sign-off; rollback via previous Worker version or deleting `careerradar-staging` only (never touch Zipora or Vercel production).
- **Gate:** Explicit owner approval required before creating any bucket, setting secrets, or running `wrangler deploy`.

