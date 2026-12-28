# DOCUMENTATION-INDEX.md

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** Created on `recovery/post-688a58b`. Lists both newly reconstructed governance/recovery docs and all **preserved original documents** in the repository.

## 1. Governance & Recovery Documents (Reconstructed in Phase R2)

| File | Purpose |
| --- | --- |
| `AGENTS.md` | Permanent engineering rules, workflow, safety gates, mobile reporting format |
| `docs/PROJECT-STATUS.md` | Current verified baseline vs. historical pre-SSD state |
| `docs/PROJECT-REQUIREMENTS.md` | Permanent product, access, pricing, data, and planned SEO requirements |
| `docs/ARCHITECTURE.md` | Surviving Vercel/Node architecture vs. historical Cloudflare Worker target |
| `docs/RECOVERY-PLAN.md` | Dependency-ordered reconstruction backlog (`DBOPT-*`, Worker, R2 V2, MCP) |
| `docs/DEVELOPMENT-CHECKLIST.md` | Provisional recovery inventory & known unresolved IDs (`47/70` NOT restored) |
| `docs/DEPLOYMENT.md` | Vercel safeguard, Cloudflare staging note, and promotion rules |
| `docs/INTEGRATIONS.md` | External services inventory (Clerk, Supabase, Turso, R2, Vercel, Cloudflare, Telegram) |
| `docs/KNOWN-ISSUES.md` | Open security advisories, data-recovery blockers, and unresolved gaps |
| `docs/HANDOVER.md` | Quick-start context handover for future recovery phases |
| `docs/ENGINEERING-LEARNING-LOG.md` | Verified lessons learned across Phases R0–R2 |
| `docs/decisions/ADR-TEMPLATE.md` | Template for future Architecture Decision Records |

## 2. Preserved Surviving Documentation (`docs/`)

- `docs/day1-2026-12-04.md` — Day 1 manual run abort, partial measurements, rollback proof
- `docs/day1-manual.md` — Manual Day 1 runbook
- `docs/remote-mcp-rollout.md` — Remote MCP OAuth 2.1, PKCE, and disabled catalogue design
- `docs/assistant-mcp-pilot.md` — Local stdio MCP pilot documentation
- `docs/catalogue-read-cost-repair.md` — Catalogue read-cost investigation & repair notes
- `docs/catalogue-read-efficiency.md` — Read-efficiency design notes
- `docs/SECURITY-DEPLOYMENT.md` — Resume security & hosting CSP/header deployment guide
- `docs/vercel-deployment.md` — Verified Vercel test deployment notes (2026-11-26)
- `docs/retired-saving-tracking.md` — Record of retiring save/follow/tracking features
- `docs/resume-and-auth-setup.md` — Private resume & auth setup
- `docs/personal-workspace.md` — Account/workspace notes
- `docs/support-pages.md` — Help, contact, and policy pages
- `docs/clerk-migration-plan.txt` / `docs/clerk-migration-status.txt` — Clerk migration docs
- `docs/discovery-rollout.txt` / `docs/live-job-feeds.txt` — Discovery & feed rollout notes
- `docs/audit-followup-20261127.md` / `docs/audit-triage-20261202.md` — Audit triage notes
- `docs/first-repair-batch.md` / `docs/prepared-filter-counts-20261202.md` / `docs/search-query-check-20261202.md`
- `docs/employer-direct-import-recovery.md` — Employer-direct import recovery notes
- `docs/myjobb-design-analysis.md` / `docs/myjobb-teardown.pdf` — Design research

## 3. Preserved Catalogue Docs & Benchmarks (`catalogue/`)

- `catalogue/README.md` — Catalogue overview
- `catalogue/incremental-launch-report-20261203.md` — Incremental cost & latency measurements
- `catalogue/capacity-report-20261203-hot.md` / `catalogue/capacity-report-20261203.md` — Capacity reports
- `catalogue/capacity-checks.md` — Capacity check procedures
- `catalogue/archive-storage.md` — Archive storage notes
- `catalogue/maintenance.md` — Maintenance notes
- `catalogue/ramp-plan.md` — Ramp plan
- `catalogue/usage-alerts.md` — Usage alert configuration
- `catalogue/setup-verification-20261202.md` — Setup verification
- `catalogue/benchmarks/` — Historical JSON benchmark evidence (`20261203/`, `20261203-hot/`, `20261203-incremental/`, `20261204-r2-prewarm/`)

## 4. Other Surviving Top-Level Docs

- `README.md` — Outdated Phase 1 foundation README (preserved as-is; refer to `docs/PROJECT-STATUS.md` for current state)
- `reports/` — Dataset validation & reconciliation summaries (6 files)

- [Frontend foundations](FRONTEND-FOUNDATIONS.md) — F1A acceptance, F1B standards, review build, preservation evidence and pending approvals.

- [Targeted frontend review and revised roadmap](FRONTEND-TARGETED-REVIEW.md) supersedes the F1B approval queue.
