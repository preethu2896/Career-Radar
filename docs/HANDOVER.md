# HANDOVER.md — Disaster Recovery Session Handover

> **RECONSTRUCTED DOCUMENT (Phase R2, 2026-12-28).** Use this document to orient any future engineering session on `preethu2896/Career-Radar`.

## 1. Where Things Stand Right Now

- **Active branch:** `recovery/post-688a58b` (pushed to GitHub; `main` untouched at `688a58bda1a7bc49d0dcc06a061437c3eed95bf9`).
- **Why we are recovering:** Owner's laptop SSD failed; local commits after `688a58b` (up to reported `d183807`) were never pushed to GitHub and cannot be recovered from GitHub (`HTTP 422`).
- **Verified baseline (Phase R1, Node v24.24.0):**
  - `npx tsc --noEmit`: PASS
  - `npm run api:build`: PASS (5 bundles + 2 isolation checks)
  - `npm run frontend:build`: PASS (1813 modules in 7.34s)
  - `npx vitest run --maxWorkers=2`: **87 test files, 642 tests PASSED** (0 fail, 0 skip)
- **Vercel safety:** Owner configured Ignored Build Step -> "Only build production" in Vercel dashboard. Latest visible deployment remains Dec 4 (`688a58b`).

## 2. Hard Rules Every Session Must Obey

1. Work exclusively on `recovery/post-688a58b`; never merge into or push to `main`.
2. Commit and push verified checkpoints to `recovery/post-688a58b` and confirm remote SHA.
3. Keep reporting mobile-friendly: **ONE single copyable plain-text fenced code block** containing Sections **A–P**.
4. Never fabricate data, metrics, or checklist IDs. Historical `47/70` is NOT restored.
5. Keep import kill switch ON and schedules OFF. Do not reset the incomplete Day 1 usage ledger.
6. Never disrupt **Zipora** (shares Cloudflare account).
7. No paid upgrades, no production deploys, no DB mutations, no secret changes without explicit owner approval.

## 3. Quick Orientation Files

Read in order:
1. `AGENTS.md`
2. `docs/PROJECT-STATUS.md`
3. `docs/PROJECT-REQUIREMENTS.md`
4. `docs/ARCHITECTURE.md`
5. `docs/RECOVERY-PLAN.md`
6. `docs/DEVELOPMENT-CHECKLIST.md`
7. `docs/KNOWN-ISSUES.md`

## 4. Environment Setup (Remote Cloud VM)

- Runtime: `export NVM_DIR=/opt/nvm && . "$NVM_DIR/nvm.sh" && nvm use 24` (`v24.24.0` / `npm v11.21.3`).
- Dependencies: `npm ci` (already installed in current VM).
- Isolated tests: `npx vitest run --maxWorkers=2`.
- Do NOT run live scripts (`test:live`, `qa-live.mjs`, `day1-manual.mts`).
