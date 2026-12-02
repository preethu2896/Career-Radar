# Catalogue read efficiency — 2 December 2026

## Delivered

- The public Vercel API now retains bounded sanitized responses in a warm process,
  in addition to the existing shared CDN caching. Equivalent pending requests share
  one upstream fetch. Cache lifetime is not reset when a local hit reaches the CDN.
- The catalogue Edge Function shares identical pending public reads, including the
  import/read-model readiness check. Separate callers receive separate response streams.
- Each worker allows at most 64 distinct pending public requests. Identical requests
  share an existing slot. Saturation returns a retryable error rather than launching
  more work. This is per worker, not a global traffic or billing cap.
- The public proxy briefly backs off fresh upstream calls after a quota block while
  allowing still-valid cached responses. Ordinary errors are not cached as successes.
- Matching company totals are reused for five minutes across pagination and sorting.
  Filter combinations have separate entries. The existing completed-snapshot cache
  invalidation clears those totals in the same process.
- Private access checks, account credentials, resumes and unlock results do not enter
  these caches. Protected employer destinations are stripped before caching.
- Job caches remain bounded by the existing 72-hour verification deadline.

## Verification and limits

Tests use synthetic in-memory records and mocked requests only. The burst test sends
1,000 identical requests to one local handler and requires a single upstream fetch.
It demonstrates coalescing; it does not establish production concurrent-user capacity,
actual billed rows, distributed cache hits or total monthly usage.

No live Turso request, employer feed refresh, scheduler activation, database migration,
quota measurement or visual design change is part of this step. No production account
or unlock is used. Run `npm test`, `npm run build`, and `npm run frontend:build`.

Deployment needs the Vercel API build and the `catalogue` Supabase Edge Function;
deploying code does not require a data query. Database-protection work still includes
measured per-query cost, global usage monitoring/budgets, bounded expensive searches,
and incremental source refresh. Automatic updates and remote MCP catalogue search
must stay disabled until their separate budgets and readiness checks are completed.
