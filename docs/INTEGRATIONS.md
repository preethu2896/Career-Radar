# INTEGRATIONS.md

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** Inventory of external services referenced by surviving code (`688a58b`) and historical architecture. **No secret values are stored here.**

| Integration | Role | Surviving Status (`688a58b`) | Notes & Constraints |
| --- | --- | --- | --- |
| **GitHub** | Source control (`preethu2896/Career-Radar`) | Active | Public, `main` unprotected, secret scanning & push protection ON, Dependabot OFF |
| **Vercel** | Current frontend & Node serverless API hosting (`bom1`) | Active | Ignored Build Step set to "Only build production" by owner |
| **Clerk** | User authentication (`@clerk/react`, `@clerk/backend`) | Active in code | Dev instance historically verified (`docs/vercel-deployment.md`); prod migration pending |
| **Supabase** | Private profiles, resume Storage, entitlements, OAuth RPC, usage ledger | Active in code | 29 surviving migrations, 6 Edge Functions; 3 historical pending migrations missing |
| **Turso / libSQL** | Job catalogue database (`@libsql/client` 0.18.0) | Active in code | Free historical allowance: 500M reads / 10M writes / 5 GB; internal target 125M reads |
| **Cloudflare R2** | Private archive & fallback snapshot storage | Active in scripts | Historical 685.82 MB archive verified; sharded V2 fallback missing |
| **Cloudflare Workers** | Historical target edge runtime | Missing in code | Staging URL `careerradar-staging.preethambhandary385.workers.dev` unverified; shares account with **Zipora** |
| **Telegram** | Operational abort/usage alerts | Active in code | Referenced in `catalogue/usage-alerts.md` & `docs/day1-2026-12-04.md` |
| **Employer ATS Feeds** | Lever, Greenhouse, Ashby (plus historical CSV sources) | Disabled (kill switch ON) | Day 1 manual sources: Meesho (Lever), InMobi (Greenhouse), Sarvam AI (Ashby) |
| **Payments** | Proposed $1 daily / $2.50 weekly / $9 monthly | Not implemented | Requires owner policy & provider approval |
| **Vercel Blob** | Legacy backup storage | Present in `package.json` | `@vercel/blob@2.9.0` carries transitive `zod` advisory; preserve historical backups |
