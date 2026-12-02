# Broad search and prepared filter counts — 2 December 2026

## Live-compatible search change

Existing FTS matching IDs now drive native rowid lookups for ordinary word/location
searches. Explicit query ordering prevents SQLite choosing broad status/source ranges
under different statistics. Company filters retain the existing company covering index.
No schema change or provider call is required for this part. Exact matching/status,
source freshness and eligibility rules remain unchanged.

## Prepared counts — local only until separately authorised

`catalogue/migrations/20261202_filter_counts.sql` creates per-source workplace/internship
totals and daily summaries. Atomic insert/delete/change triggers keep them consistent
with the actual snapshot writer, including closing, reopening and source changes.
The migration backfills totals by reading open jobs twice; it does not rewrite jobs,
change verification dates or access private accounts. It must NOT run under the current
stop on live Turso reads. No scheduler or MCP catalogue flag is enabled.

The capability marker `filter_counts=source-facets-v1` is written only at successful
commit. The API checks it along with existing readiness metadata. Without that marker
it uses the original count path; deploying code alone does not activate the totals.

Prepared counts are selected for workplace-only and internship-only filters. Selective
fresher/mixed filters retain their cheaper existing indexes. Text, company and location
counts keep exact matching instead of incorrectly combining unrelated facet totals.
Whole-day summaries and exact boundary timestamp checks preserve rolling 24-hour,
7-day and 30-day counts, excluding future postings from those windows. Sources still
expire after 72 hours. An empty total avoids unnecessary timestamp queries.

## Evidence and limits

The generated 20,000-job/100-company fixture retained the same 31 result sets/counts.
Tests compare prepared counts with the legacy SQL across date boundaries and filter
combinations; direct summary tests cover workplace/internship combinations the API deliberately
leaves on the legacy path. Fresher counts retain their existing index. Migration replay, changes, delete, rollback and snapshot writer
updates are checked using synthetic data only.

The first implementation performed worse on some selective filters. It was refined,
then those query shapes were left on the original indexes. Approximate local SQLite
instructions (not rows or billing) for whole requests were:

- Workplace Remote: 238,600 before; 207,900 with prepared summaries.
- Internship only: 109,800 before; 99,900 with prepared summaries.
- Onsite + freshers: prepared version was worse (71,000 versus 62,200), so the API
  keeps the original 62,200-instruction path for this combination.

These numbers do NOT prove production billed-read savings or 1,000-user capacity.
An indexed request can still examine many true matches. The 20,000-record fixture
already chose an efficient FTS route before this change; that case showed no claimed
extra saving. The new plan checks also prevent the broad-index route seen on smaller
fixtures and under different planner statistics. C++/C# and very short
substring fallbacks remain expensive; arbitrary text counts are not constant-cost.
The installed libSQL client's public ResultSet does not provide a rowsRead field;
rowsAffected describes writes, not billed reads. No fabricated read-count ceiling is
asserted. Provider usage measurement is still a separate authorised step.

## Checks

`npm test -- --maxWorkers=2` avoids local contention from the embedded PostgreSQL
test suites. The initial full parallel run timed out; the limited-worker rerun passed.
`npm run build` validates types and generated API bundles. The query-plan script's
`--prepared-counts` flag applies the migration only to its newly generated in-memory
fixture, never to Turso or a catalogue backup.

Live follow-up needs approval for the one-time totals setup and a controlled usage
measurement. It is not permission to refresh feeds, import jobs, upgrade hosting or
activate automatic updates.
