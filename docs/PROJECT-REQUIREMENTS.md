# PROJECT-REQUIREMENTS.md

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** Consolidated from owner-provided permanent requirements and surviving repository evidence at `688a58b`. Clearly distinguishes **current surviving features** from **historical/planned requirements**.

## 1. Core Product Identity & Audience

- CareerRadar is a **genuine employer-sourced job discovery platform**.
- Initial audience: Indian freshers, students, internship seekers, and job seekers.
- Worldwide job discovery remains supported.
- **Data integrity:** Zero fake jobs, fake companies, invented statistics, testimonials, or fabricated previews. Preserve legitimate empty states.

## 2. Access, Entitlements & Pricing

- **Free tier:** Browsing, searching, filtering, and job details are free.
- **Application-link protection:** Three distinct free application-link unlocks per account. Repeat access to an already-unlocked job does not consume another unlock. (Surviving migration: `supabase/migrations/202611260001_application_access.sql`.)
- **Company career links:** Pro-only under historical policy.
- **Hard security rule:** Never expose protected application URLs or private company career links through public APIs or MCP.
- **Proposed pricing (requires owner approval before implementation):**
  - Daily: `$1`
  - Weekly: `$2.50`
  - Monthly: `$9`
- **Payments status:** Not implemented in surviving `688a58b`. Final payment policy and gateway choice require owner approval.

## 3. Account, Onboarding & Retired Features

- Preserve existing Clerk authentication, Supabase identity mapping, private resume onboarding (`202611290001_onboarding_resume.sql`), and account settings.
- **Retired features (DO NOT restore without approval):** Job saving, company following, and application tracking (retired in commit `14c6af9` / `202612020001_retire_saved_tracker.sql`).

## 4. Database, Cost & Collection Requirements

- **Turso Free historical allowance:** 500M monthly rows read, 10M rows written, 5 GB storage.
- **Internal planning ceiling:** 125M monthly rows read.
- **Per-request target:** <= 100 uncached rows read per public request path.
- **Initial eligible public catalogue cap:** 5,000 jobs.
- **Cold listing latency target:** < 1.5 seconds.
- **Public freshness window:** 72 hours.
- **Historical retention:** Preserve historical records; never delete indiscriminately.
- **Expiry & closure policy:**
  - Remove expired jobs from public eligibility.
  - Close historical jobs **only after two consecutive successful complete employer-board checks** confirm absence.
  - Failed, incomplete, empty, or suspiciously reduced (>50% drop) responses must **never** close jobs.
- **Safety switches:** Import kill switch stays **ON** and schedules stay **OFF** until explicitly approved. No unrestricted scans or unbounded retries.
- **Archive preservation:** Preserve private R2 archives and old backup objects (historical archive: 272,227 jobs, 20,513 companies, 15,142 sources, ~685.82 MB).

## 5. Infrastructure & Launch Gates

- **Free-first constraint:** No paid infrastructure upgrades without separate owner approval.
- **Preserve Zipora:** CareerRadar and Zipora historically share a Cloudflare account. Never alter or disrupt Zipora.
- **Pre-launch gates:**
  - Complete final frontend design and responsive verification (`FE-03`).
  - Complete remote MCP acceptance and external AI client testing (`MCP-03`).
  - Reconcile Day 1 incomplete usage ledger before retrying imports (`DB-04`, `JOB-04`).

## 6. Planned SEO & AI Discovery Requirements (NOT Yet Implemented)

Based on historical competitor research (RemJobs, Mindcase) — **planned only, do not implement during R2**:

- Crawlable HTML job and company pages.
- Role, location, fresher, internship, and remote landing pages backed by genuine counts and minimum inventory thresholds.
- Canonical URLs and structured `JobPosting` JSON-LD data with expired-job handling.
- XML sitemaps and `robots.txt`.
- AI crawler policies and cost protection.
- `llms.txt`, `llms-full.txt`, and `skills.md`.
- MCP setup documentation and AI client onboarding.
- Referral analytics and crawler monitoring.
