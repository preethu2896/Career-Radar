# Eligible catalogue capacity report — 3 December 2026

## Scope and outcome

200/200 cold query checks passed (50 routes at each of 21, 5,000, 20,000 and 50,000 eligible jobs). Maximum measured request cost: **57 provider rows read**, including readiness metadata. No request plan scanned the historical jobs table. The tested default list at 50,000 jobs cost 55 reads. This replaces the previous 71,185-read default-path observation.

The original 272,227 historical jobs remain intact. Larger local scenarios use real archived rows, with simulated freshness only in local derived tables; these are stress scenarios, not claims that those jobs are currently open. No synthetic jobs were published. No updates or cron were enabled.

## Cold query results

Each cell is `rowsRead / PASS`. Rejected offsets and short/symbol searches pass with no catalogue query. EXPLAIN statements and scenario discovery are measured separately from request cost. Full query text, plans, bytes and times are in the accompanying JSON.

| Query path | 21 | 5,000 | 20,000 | 50,000 |

|---|---:|---:|---:|---:|

| list checked | 49 / PASS | 55 / PASS | 55 / PASS | 55 / PASS |

| list posted | 49 / PASS | 55 / PASS | 55 / PASS | 55 / PASS |

| list company sort | 49 / PASS | 55 / PASS | 55 / PASS | 55 / PASS |

| page 2 | 13 / PASS | 13 / PASS | 13 / PASS | 13 / PASS |

| deep 10000 | 6 / PASS | 6 / PASS | 6 / PASS | 6 / PASS |

| deep 1000000 | 6 / PASS | 6 / PASS | 6 / PASS | 6 / PASS |

| workplace Remote | 26 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| workplace Onsite | 7 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| workplace Hybrid | 7 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| experience internship | 7 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| experience freshers | 7 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| location India | 8 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| location Bengaluru | 7 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| location London | 7 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| combo | 9 / PASS | 10 / PASS | 11 / PASS | 18 / PASS |

| company filter | 7 / PASS | 14 / PASS | 34 / PASS | 48 / PASS |

| company ID filter | 51 / PASS | 13 / PASS | 33 / PASS | 57 / PASS |

| search python | 32 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| search engineer | 16 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| search software | 7 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| search a | 0 / PASS | 0 / PASS | 0 / PASS | 0 / PASS |

| search c++ | 7 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| search c# | 7 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| search .net | 7 / PASS | 14 / PASS | 44 / PASS | 56 / PASS |

| search % | 0 / PASS | 0 / PASS | 0 / PASS | 0 / PASS |

| search _ | 0 / PASS | 0 / PASS | 0 / PASS | 0 / PASS |

| search empty | 49 / PASS | 55 / PASS | 55 / PASS | 55 / PASS |

| posted 24h | 7 / PASS | 7 / PASS | 7 / PASS | 7 / PASS |

| companies recent | 8 / PASS | 55 / PASS | 55 / PASS | 55 / PASS |

| companies name | 8 / PASS | 55 / PASS | 55 / PASS | 55 / PASS |

| companies search | 7 / PASS | 46 / PASS | 56 / PASS | 56 / PASS |

| companies city | 7 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| companies industry | 7 / PASS | 7 / PASS | 7 / PASS | 7 / PASS |

| companies added | 9 / PASS | 56 / PASS | 56 / PASS | 56 / PASS |

| companies deep | 6 / PASS | 6 / PASS | 6 / PASS | 6 / PASS |

| company detail ID | 7 / PASS | 7 / PASS | 7 / PASS | 7 / PASS |

| company detail path | 7 / PASS | 7 / PASS | 7 / PASS | 7 / PASS |

| job detail ID | 8 / PASS | 8 / PASS | 8 / PASS | 8 / PASS |

| stale job detail | 6 / PASS | 6 / PASS | 6 / PASS | 6 / PASS |

| facets | 7 / PASS | 7 / PASS | 7 / PASS | 7 / PASS |

| company facets | 7 / PASS | 7 / PASS | 7 / PASS | 7 / PASS |

| company count | 7 / PASS | 7 / PASS | 7 / PASS | 7 / PASS |

| company activity | 7 / PASS | 7 / PASS | 7 / PASS | 7 / PASS |

| job detail slugs | 8 / PASS | 8 / PASS | 8 / PASS | 8 / PASS |

| internship + workplace | 8 / PASS | 21 / PASS | 57 / PASS | 57 / PASS |

| fresher + workplace | 7 / PASS | 21 / PASS | 57 / PASS | 57 / PASS |

| company + exclude | 50 / PASS | 11 / PASS | 32 / PASS | 56 / PASS |

| posted 7d | 7 / PASS | 7 / PASS | 7 / PASS | 7 / PASS |

| posted 30d | 7 / PASS | 55 / PASS | 55 / PASS | 55 / PASS |

| companies combo | 7 / PASS | 9 / PASS | 9 / PASS | 9 / PASS |

The 20-page signed-cursor limit and query/generation binding also have unit checks. Read-cost tests include deep-offset rejection, page two, invalid cursor, empty query, C++, C#, .NET, %, _, short strings, expiry visibility, combined filters and all public company actions. Some filters have zero matches in some real scenarios; nonzero matching and expiry correctness are additionally checked in isolated fixtures.

## Local load test

Autocannon, 20 connections, approximately 30 seconds per scenario; mix 60% list/filter, 25% search, 10% job, 5% company. CDN-equivalent shared response caching is simulated locally, not a production load test. All observed errors, timeouts and non-2xx responses were zero in these final runs.

| Eligible jobs | Completed requests | p95 ms | Cache hit % | Total rows read | Reads/request | 12h working-set monthly model |

|---|---:|---:|---:|---:|---:|---:|

| 21 | 162,059 | 8.27 | 99.977 | 308 | 0.00190 | 18,480 |

| 5,000 | 99,700 | 12.27 | 99.948 | 953 | 0.00956 | 57,180 |

| 20,000 | 103,194 | 8.52 | 99.940 | 957 | 0.00927 | 57,420 |

| 50,000 | 60,676 | 14.45 | 99.891 | 957 | 0.01577 | 57,420 |

An earlier 20k run had client timeouts during concurrent manifest decoding. Sharing one decoded manifest per exact DB generation removed those timeouts in the final rerun. An initial parallel full-suite run also hit six local PostgreSQL setup timeouts while restoring a large file; rerunning with two test workers passed all 612 tests.

## Monthly read model

1,000 daily users × 10 requests × 30 days = **300,000 requests/month**. The acceptance ceiling is **125,000,000**, 25% of the 500,000,000 monthly cap.

- Conservative tested-route allowance, all requests cold: 300,000 × 100 = **30,000,000** reads (6% of cap; PASS). Using the measured worst case of 57 gives 17,100,000. These are supported query-shape projections, not an unlimited arbitrary-input proof.

- The repeated 20-route working set with 12h refresh gives **57,420/month** at 50k. That is workload-specific; the >99% short-run hit rate is not a promise about future user search diversity.

- Unchanged 50k hot rebuild measured **573,155 reads / 65,731 writes**. Sixty cycles would consume 34,389,300 reads and 3,943,860 writes. Full hot export measured 278,106 reads; sixty backups add 16,686,360. Combined with the conservative 30M serving allowance: **81,075,660 reads**.

- **Not certified:** raw ATS ingestion, a changed-membership whole-queue cycle, usage-feed completeness and large fallback shards. An initial 50k bootstrap cost 1,648,003 reads including description/hash setup. Repeating that bootstrap 60 times plus backups and 30M serving would exceed 125M; bootstrap must not become the twice-daily refresh. `CATALOGUE_UPDATE_BUDGET_CERTIFIED` remains false/unset.

The model uses compressed membership sets prepared from FTS5 on eligible rows only. This keeps billed row reads small, but one fully cold 50k list receives around **1.84 MB of SQL response JSON** and decodes a ~4.15 MB index. Cold local request latency can be seconds; warm load p95 above is not cold latency. Shared generation caching reduces repeated decode work. Before substantially larger catalogues, shard indexes and measure transfer/CPU limits as well as row reads.

## Backup verification and retention

Historical archive: 685,817,808 bytes, SHA-256 `9112b9e2f3b1b67f99b4fdc6af8d776614b1d0d052a63b88189fbc69022adc47`. Its existing private off-Turso object was verified without uploading it again. The successful prior restore took **240,902 ms**, with 272,227 jobs, 20,513 companies, 15,142 sources and 6 metadata rows; foreign-key checks passed. Raw description text accounts for ~1.00 GB logical content, including ~560 MB stored encoded bodies. Keep this as an indefinite private archive; do not purge historical production rows in this change.

50k hot-only backup: **127,132,629 bytes**, SHA-256 `9967abdc80ceeb6dd772520d4096b7a027c3e0256f99b7ae7cff977001a6283f`. Restore passed in **160,140 ms**, creating a 461,139,968-byte local DB. It contains 50k slim rows, 50k details, 7,861 companies, 170,222 prepared sets, state/sequence and five public metadata keys; no original historical tables.

Retention is now **7 rolling hot-only backups**, with the historical archive excluded from pruning. Seven stress backups use 889,928,403 bytes; together with the immutable archive that is **1,575,746,211 bytes**. **FAIL for a 1 GB storage allowance.** Current 21-job backups are tiny, but before 50k eligible jobs use private storage with sufficient free capacity (or measured content-deduplicated backups). No upgrade/charge was made and the stress backup was not uploaded.

## Cache, expiry and failure checks

Public data endpoints use 12-hour Vercel shared-cache headers, capped by source expiry, tagged `careerradar-public-catalogue`. HTML is a static SPA shell, not ISR. User entitlements and private details are outside public caches. Assistants use the same public API/cache; they cannot fall back to historical MCP search in production. Cursor depth is capped at 20; nonzero offsets are rejected.

Generation-bound signed cursors prevent mixing publications. Refresh publishes hot rows/counts/facets in one transaction. Expired rows are hidden on every hot read, even before explicit physical expiry maintenance. Original jobs remain archived, not exposed. A metadata-only generation cache coalesces cold decoding.

A successful explicit cycle finalize purges the public tag. Purge is authenticated; both mock checks and a real hosted purge returned success. No durable retry outbox exists yet, so an unsuccessful purge must be retried manually. No cron or automatic finalize dispatcher has been installed. The last verified public snapshot remains the 429/outage fallback; stale/ineligible records cannot be revived. The exporter now reads only hot tables. **At 50k, full-description snapshots can exceed the existing 10 MB compressed fallback limit; sharded fallback snapshots still need implementation/testing before publishing that volume.**

## Usage alerts

Telegram primary and Resend fallback are implemented at 50%, 80% and 95%, including billing month, used rows/cap/percentage and the top three endpoints by reads. A durable claim prevents automatic duplicate delivery per month/threshold. Failed or interrupted claims need manual review; a test does not consume thresholds. Mock delivery, fallback, authorization, month reset and duplicate suppression pass.

**Live delivery not configured:** the requested credentials were absent in local and Vercel environment metadata. No secret was printed and no external alert was sent. The authenticated hosted --test request returned 503 / ALERT_CHANNELS_NOT_CONFIGURED, with zero Turso reads. A complete rowsRead ledger must be fed to the runner; no logging/alert schedule was enabled. See `usage-alerts.md`. Unknown/partial provider measurements fail closed; cached origin headers must never be counted again as new reads.

## Production checks and deployment

The production hot model now contains **21 eligible jobs / 1 hiring company**. Its 43,664-byte private off-Turso backup passed restore in 628 ms. Seven current-sized copies need 305,648 bytes. The new sanitized hot-only outage snapshot contains the same 21 jobs / 1 company, occupies 21,975 bytes, and is configured privately for the next deployment. Local simulation against that actual private object returned all 21 jobs for both 429 and 503, with zero production DB requests.

| Hosted path              | Cold reads | Repeat cache | New repeat reads | Cold latency ms | Repeat ms |
| ------------------------ | ---------: | ------------ | ---------------: | --------------: | --------: |
| Jobs list                |         47 | Vercel HIT   |                0 |           2,851 |       299 |
| Company detail           |          5 | Vercel HIT   |                0 |             789 |        39 |
| Job detail + description |          6 | Vercel HIT   |                0 |           2,471 |        51 |

Actual public apply links remained hidden. Real authenticated tag purge returned HTTP 200 / purged=true. Origin responses use a 12-hour shared TTL capped by remaining eligibility; Vercel consumes the private CDN header and the browser still receives no-store. The six checks prove repeat HITs, not a production >90% traffic-wide hit ratio; that ratio is measured only in local load tests.

**Total production reads from this work: 539** = 481 derived-table setup + 58 light checks. Unknown costs: zero. Nine bounded setup HTTP requests plus six website checks, one purge and one alert configuration check = **17 data/control requests**. The read transport's upper bound is also 17 provider HTTP requests (nine setup + eight indexed SELECTs). No production load test was run.

See `production-hot.json`, `production-checks.json`, `outage-snapshot.json` and `alert-live-test.json` for the bounded ledger. Only derived public tables and public metadata may be changed; original jobs/sources/companies are blocked by the publisher mutation guard. No production load test, historical purge, automatic update or cron is permitted.

## Remaining launch gates

1. Configure notification credentials privately and send `--test`; connect a complete provider/origin usage ledger.

2. Measure a full changed-source ingest/finalize cycle before certifying twice-daily updates; keep all update gates off meanwhile.

3. Provide enough private backup storage and shard the outage snapshot before publishing 50k live eligible jobs.

4. Hosted CDN repeat HIT and real purge are verified. Keep monitoring cache diversity and cold transfer/latency; local load results do not prove a production-wide hit ratio.
