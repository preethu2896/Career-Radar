# Local search query check — 2 December 2026

## Scope and method

Only generated fixtures are used: 100 synthetic companies and 20,000 synthetic jobs.
`scripts/check-query-plans.mts` runs 31 representative website/assistant operations,
captures their actual EXPLAIN QUERY PLAN output, statement timings and result IDs.
It accepts an optional report path and optional export path for this generated fixture.
It never accepts or opens a catalogue backup, database URL, auth token or environment file.

Example: `npx tsx scripts/check-query-plans.mts reports/local-query-plans.json`.
The report directory must already exist. No production request is made.

## Fixed

Named-company job filters previously joined company-name matching against job rows.
They now resolve matching company IDs once, use the existing company/job index and
avoid the unnecessary company join during counting and matching. Name fragments,
normalisation, date filters, roles, work modes, pagination and original sorting are retained.
No index migration or job-data rewrite is required.

Percent and underscore previously acted as SQL LIKE wildcards in substring fallbacks.
They now mean literal characters in job, company and location searches. Real punctuation
skills (including C++ and C#) remain searchable. This deliberately prevents `%` alone
from matching every unrelated record; it does not remove any postings.

## Evidence and remaining work

On the synthetic fixture, a named-company query used about 13,800 SQLite execution
instructions after the change versus 413,300 before. The matching Python/company query
used about 49,100 versus 194,900. These approximate local execution-instruction counts
are NOT rows scanned, provider billing, production latency or capacity guarantees.

The report explicitly includes source-wide indexed job ranges. Merely seeing SEARCH
instead of SCAN is not proof that a query is cheap: an indexed status/source range can
still visit many open jobs. Broad exact counts, short substring queries and punctuation
fallbacks still need work. The company directory's substring search also still examines
company records. No claim is made that all expensive searches or monthly limits are solved.

Actual Turso row usage remains unmeasured under the user's stop on live reads.
No scheduler, MCP catalogue flag, subscription behavior, private data or design is changed.
