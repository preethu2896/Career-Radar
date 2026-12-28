# AGENTS.md — CareerRadar Engineering Governance

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** This file was reconstructed on branch `recovery/post-688a58b` from surviving repository state (`688a58bda1a7bc49d0dcc06a061437c3eed95bf9`) and owner-provided historical requirements following a local SSD failure. It is **not** an exact copy of any lost original file.

## 1. Mission & Non-Negotiable Principles

CareerRadar is a genuine, employer-sourced job discovery platform.

- **Free-first infrastructure:** Do not purchase or trigger paid upgrades without explicit owner approval.
- **No fabricated data:** Never invent jobs, companies, statistics, testimonials, previews, or checklist IDs. Preserve legitimate empty states.
- **Preserve production data & sibling projects:** Never delete historical job rows, R2 archives, old backups, Supabase private records, or existing deployments. Preserve **Zipora** (which historically shares the Cloudflare account with CareerRadar) completely.
- **No unauthorized merges or deploys:** Never merge into `main`, push to `main`, force-push, run production migrations/imports, change repository visibility, or rotate secrets without explicit owner approval.

## 2. Permanent Branch & Checkpoint Workflow

- Active recovery branch: `recovery/post-688a58b`.
- `main` must remain at `688a58bda1a7bc49d0dcc06a061437c3eed95bf9` until the owner authorizes a merge.
- Every verified development milestone must be committed and pushed to the approved non-production checkpoint branch.
- Verify the remote commit SHA (`git ls-remote` / GitHub API) after every authorized push.
- Never leave completed work solely inside a temporary cloud workspace.

## 3. Before Every Implementation Task

1. Read the relevant project documentation (`docs/DOCUMENTATION-INDEX.md`, `docs/PROJECT-STATUS.md`, `docs/ARCHITECTURE.md`, and domain-specific surviving docs).
2. Explain the problem and root cause.
3. Identify exact affected files and functions.
4. Explain the proposed solution and alternatives.
5. Explain cost, security, performance, risks, and rollback plan.
6. Define measurable acceptance criteria.
7. Request owner approval before expanding scope or implementing new features.

## 4. After Every Approved Task

1. Run essential local build, TypeScript, security, and targeted tests (using Node.js 24.x via `/opt/nvm`).
2. Prefer hosted-first verification for real functionality once a safe staging environment is authorized.
3. Verify desktop and mobile real-user workflows when UI changes apply.
4. Track **five separate statuses** — never conflate them:
   - Implementation
   - Local testing
   - Hosted staging
   - Real-user testing
   - Production verification
5. Update relevant documentation and `docs/DEVELOPMENT-CHECKLIST.md`.
6. Commit and push safe checkpoints to `recovery/post-688a58b` and verify remote SHA.
7. Explain engineering concepts learned and interview preparation questions/answers.

## 5. Permanent Mobile Reporting Requirement

The owner is working from a mobile phone following a laptop SSD failure.

- Deliver **every complete engineering report** inside **ONE single copyable plain-text fenced code block**.
- Do not split reports across multiple code blocks or place tables outside the block.
- Do not use nested code fences inside the block.
- Include Sections **A–P**:
  - A. Task objective
  - B. Problem and root cause
  - C. Previous implementation
  - D. Actions completed
  - E. Technical walkthrough
  - F. Before-and-after comparison
  - G. Architecture implications
  - H. Exact commands and results (secrets redacted)
  - I. Tests and verification
  - J. Performance and infrastructure impact
  - K. Security findings
  - L. Files changed
  - M. Engineering concepts learned
  - N. Interview questions and answers
  - O. Checklist updates
  - P. Completed, failed, pending, unverified, blockers, decisions made without approval, and one recommended next task

## 6. Runtime & Verification Conventions

- Repository pins `"engines": { "node": "24.x" }` in `package.json`. Use Node.js 24.x (installed via `/opt/nvm`, `v24.24.0` verified in Phase R1).
- Do not run live production scripts (`npm run test:live`, `scripts/qa-live.mjs`, `scripts/day1-manual.mts`) without explicit authorization and safe credentials.
- Use `npx vitest run --maxWorkers=2` for full isolated regression runs (uses disposable PGlite Postgres).
- Never auto-fix `npm audit` findings with breaking upgrades (`npm audit fix --force`) without explicit review.

## 7. Key Operational Guardrails

- Keep job import kill switch **ON** and schedules **OFF** until explicitly approved.
- Never reset or clear the incomplete Day 1 usage ledger without reconciling provider-side usage.
- Never expose protected application URLs or company career links through public APIs or MCP.
- Do not restore retired job saving, company following, or application tracking features without approval.
