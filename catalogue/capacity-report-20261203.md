# CareerRadar capacity evidence — 3 December 2026

**NOT READY: the 1,000-daily-user read-budget target failed. Automatic updates remain disabled.**

## Safety and measurement

No production jobs were added, removed or modified. No production load test ran. Production checks stopped at 17 requests and 2,308 rows read. All load/query testing used the restored real catalogue locally; no invented jobs were inserted.

Cold queries were measured using the libSQL HTTP rows_read counter, including readiness metadata, with a fresh request cache scope. EXPLAIN counters are excluded. Official local libSQL server 0.24.32 ran through WSL; production reports SQLite 3.47.0. Planner/statistics and hardware differences limit direct production extrapolation.

Two local scenarios: Current retains restored source timestamps (21 eligible jobs at 2026-12-03T05:47:20.536Z); Full-source stress sets enabled sources to that same timestamp locally, without changing jobs. This deliberately stresses tied ordering and does not verify historical jobs as live. Neither scenario was published.

## 1. Backup verification

The 685,817,808-byte gzip archive restored in **240,902 ms (4 min 0.9 sec)**. SHA-256: `9112b9e2f3b1b67f99b4fdc6af8d776614b1d0d052a63b88189fbc69022adc47`. Foreign-key validation passed. The restored SQLite file was about 1.48 GB; preparing derived indexes/read models took another 549,748 ms and produced a 1,854,107,648-byte local file.

| Table | Restored rows |
|---|---:|
| catalogue_jobs | 272,227 |
| catalogue_companies | 20,513 |
| catalogue_sources | 15,142 |
| catalogue_meta | 6 |

| Largest measured column | Logical UTF-8 bytes |
|---|---:|
| jobs.description | 1,001,444,901 |
| jobs.search_text | 21,916,203 |
| jobs.application_url | 18,979,530 |
| jobs.source_url | 17,910,696 |
| companies.record_json | 14,167,916 |
| jobs.title | 9,497,877 |
| jobs.location | 6,309,139 |
| jobs.skills | 3,537,492 |

Descriptions dominate. 178,561 descriptions already contain CRGZ1 compressed/base64 data occupying 559,716,166 bytes; compressing already-compressed content again gives limited savings. These column figures are logical sizes, not an attribution of exact gzip bytes.

There are 271,958 records marked OPEN, but only 21 meet current enabled-source/recent-success eligibility. Lists, search, snapshot fallback and direct job lookups enforce eligibility. A production stale-ID lookup returned null using 11 reads. This proves policy enforcement, not a fresh employer-site verification of every job.

**Recommendation: archive first, do not purge now.** Keep historical records outside the hot serving database after verified backups and sufficient retention capacity are established. No purge was performed.

The raw backup is stored off Turso in private Vercel Blob. `scripts/retain-catalogue-backups.mjs` keeps the newest seven matching raw backups; defaults to dry-run and requires --apply for deletion. Actual dry-run found one backup, kept one, deleted zero. Seven copies at this size require 4,800,724,656 bytes: the current 1 GB free Blob allowance cannot hold them. **Seven-copy retention capacity is unresolved**; the script is ready, but no scheduled retention or paid storage was enabled. Raw archive URLs and credentials are intentionally excluded.

## 2. Cold query-path results

Pass requires successful completion, no confirmed base jobs-table SCAN, and rowsRead <=100. Indexed SEARCH operations can still read many thousands of rows. EXPLAIN showed no confirmed full base jobs-table SCAN in these captured plans; outer SCAN j operations over UNION-derived results are recorded separately and are not mislabeled as base-table scans. Company-table scans remain expensive.

| Query path | Current rowsRead | Result | Full-source rowsRead | Result |
|---|---:|---|---:|---|
| list checked (`action=jobs`) | 71,185 | FAIL | 712,516 | FAIL |
| list posted (`action=jobs&sort=posted`) | ≥70,926 (timeout) | FAIL | 133,524 | FAIL |
| list company sort (`action=jobs&sort=company`) | 937,122 | FAIL | 133,671 | FAIL |
| page 2 (`action=jobs&offset=24`) | 71,019 | FAIL | 884,156 | FAIL |
| deep 10000 (`action=jobs&offset=10000`) | 71,019 | FAIL | 1,258,548 | FAIL |
| deep 1000000 (`action=jobs&offset=1000000`) | 71,019 | FAIL | 1,272,349 | FAIL |
| workplace Remote (`action=jobs&workMode=Remote`) | 9,472 | FAIL | 287,302 | FAIL |
| workplace Onsite (`action=jobs&workMode=Onsite`) | 16 | PASS | 275,071 | FAIL |
| workplace Hybrid (`action=jobs&workMode=Hybrid`) | 16 | PASS | 250,852 | FAIL |
| experience internship (`action=jobs&experience=internship`) | 19 | PASS | 221,050 | FAIL |
| experience freshers (`action=jobs&experience=freshers`) | 16 | PASS | 39,003 | FAIL |
| location India (`action=jobs&location=India`) | 62 | PASS | 85,879 | FAIL |
| location Bengaluru (`action=jobs&location=Bengaluru`) | 62 | PASS | 61,522 | FAIL |
| location London (`action=jobs&location=London`) | 62 | PASS | 129,060 | FAIL |
| combo (`action=jobs&location=India&workMode=Remote&experience=freshers`) | 62 | PASS | 58,069 | FAIL |
| company filter (`action=jobs&company=SpaceX`) | 58,722 | FAIL | 61,857 | FAIL |
| company ID filter (`action=jobs&companyId=company-ff9d77b6c4d7c122372e5cf8`) | 326 | FAIL | 146 | FAIL |
| search python (`action=jobs&query=python`) | 185 | FAIL | 429,285 | FAIL |
| search engineer (`action=jobs&query=engineer`) | 129 | FAIL | 692,033 | FAIL |
| search software (`action=jobs&query=software`) | 104 | FAIL | 200,081 | FAIL |
| search a (`action=jobs&query=a`) | 0 | PASS | 0 | PASS |
| search c++ (`action=jobs&query=c%2B%2B`) | 104 | FAIL | 109,982 | FAIL |
| search c# (`action=jobs&query=c%23`) | 104 | FAIL | 49,047 | FAIL |
| search .net (`action=jobs&query=.net`) | 104 | FAIL | 18,796 | FAIL |
| search % (`action=jobs&query=%25`) | 0 | PASS | 0 | PASS |
| search _ (`action=jobs&query=_`) | 0 | PASS | 0 | PASS |
| search empty (`action=jobs&query=`) | 71,185 | FAIL | 712,516 | FAIL |
| posted 24h (`action=jobs&posted=1`) | 70,930 | FAIL | 118,123 | FAIL |
| companies recent (`action=companies`) | 138 | FAIL | 138 | FAIL |
| companies name (`action=companies&sort=name`) | 138 | FAIL | 138 | FAIL |
| companies search (`action=companies&query=space`) | 25,340 | FAIL | 25,340 | FAIL |
| companies city (`action=companies&city=Bengaluru`) | 24,116 | FAIL | 24,116 | FAIL |
| companies industry (`action=companies&industry=Software`) | 41,035 | FAIL | 41,035 | FAIL |
| companies added (`action=companies&added=1`) | 20,546 | FAIL | 20,546 | FAIL |
| companies deep (`action=companies&offset=10000`) | 10,138 | FAIL | 10,138 | FAIL |
| company detail ID (`action=company&id=company-ff9d77b6c4d7c122372e5cf8`) | 10 | PASS | 10 | PASS |
| company detail path (`action=company&path=%2Fjobs%2Funknown%2Funspecified%2F10a-labs-638ca28c`) | 10 | PASS | 10 | PASS |
| job detail ID (`action=job&id=02ad7f83-7eb3-5fbb-a333-0cdf22fa19ef`) | 12 | PASS | 12 | PASS |
| stale job detail (`action=job&id=0153bcaa-d81a-5fce-a72b-fed6c0474560`) | 12 | PASS | 12 | PASS |
| facets (`action=facets`) | 17 | PASS | 90,268 | FAIL |
| company facets (`action=company_facets`) | 41,035 | FAIL | 41,035 | FAIL |
| company count (`action=counts`) | 114 | FAIL | 114 | FAIL |
| company activity (`action=company_activity&ids=%5B%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%2C%22company-ff9d77b6c4d7c122372e5cf8%22%5D`) | 86 | PASS | 2,305 | FAIL |
| job detail slugs (`action=job&company=10a-labs&role=virologist-ai-safety-and-evaluations-02ad7f837eb37fbb`) | 12 | PASS | 12 | PASS |
| internship + workplace (`action=jobs&experience=internship&workMode=Remote`) | 16 | PASS | 48,489 | FAIL |
| fresher + workplace (`action=jobs&experience=freshers&workMode=Onsite`) | 16 | PASS | 37,097 | FAIL |
| company + exclude (`action=jobs&companyId=company-ff9d77b6c4d7c122372e5cf8&exclude=02ad7f83-7eb3-5fbb-a333-0cdf22fa19ef`) | 313 | FAIL | 133 | FAIL |
| posted 7d (`action=jobs&posted=7`) | 70,930 | FAIL | 118,123 | FAIL |
| posted 30d (`action=jobs&posted=30`) | 176,923 | FAIL | 259,636 | FAIL |
| companies combo (`action=companies&query=software&city=Bengaluru&industry=Software`) | 41,035 | FAIL | 41,035 | FAIL |

Current: 20/50 pass. Full-source: 8/50 pass. Timeout costs are known partial reads only; they are failures, never zero-cost successes.

The machine-readable companion files include all captured plans, timings, result counts and individual failures.

## 3. Local load test

Autocannon: 30 seconds, 20 connections, a repeating 20-route working set. Received traffic is rotated 60% list/filter, 25% search, 10% job detail, 5% company detail. Cache hits count actual HIT responses; coalesced misses are not called hits. p95 covers completed responses; timeouts are reported separately. Local fallback was disabled in this test so failures were not hidden.

| Measurement | Current eligibility | Full-source stress |
|---|---:|---:|
| Completed requests | 31,127.000 | 93,896.000 |
| Received requests | 31,150.000 | 93,916.000 |
| p95 ms | 8.539 | 7.694 |
| Rows read | 1,920,865.000 | 4,335,820.000 |
| Reads/completed request | 61.711 | 46.177 |
| Reads/origin request | 91,469.762 | 216,791.000 |
| Timeouts | 23.000 | 0.000 |
| Non-2xx responses | 19.000 | 0.000 |
| Unmeasured timed-out queries | 1.000 | 0.000 |
| Cache hit ratio | 99.631% | 99.922% |
| Monthly requests modeled | 300,000 | 300,000 |
| Warm-burst-only extrapolation (insufficient proof) | 18,513,172 | 13,853,050 |
| Hourly working-set refresh model | ≥1,383,022,800; incomplete | 3,121,790,400 |
| Required monthly ceiling (25% of 500M) | <125,000,000 | <125,000,000 |
| Budget outcome | FAIL | FAIL |

Actual received mix (list/search/job/company): current 18,694 / 7,785 / 3,114 / 1,557; full 56,352 / 23,479 / 9,390 / 4,695.

The short warm burst exceeds the >90% cache-hit goal, but is not evidence of monthly affordability. With a one-hour TTL, refilling even this exact 20-route shared working set 24 times/day for 30 days produces the larger model above. More unique searches, cold workers or traffic spread may cost more. This is a conditional capacity model, not a measured monthly bill. Current has one timed-out statement with unknown final cost, so its model is a lower bound. Fast warm-cache p95 does not prove cold reliability or production latency.

## 4. Cache and outage checks

Production list/job/company API requests returned CDN MISS followed by HIT on identical repeats. First origin costs: jobs limit=1 2,037; job detail 11; company detail 9; companies limit=1 137. Each CDN repeat required zero new Turso reads. Cached origin cost headers describe the original fill and must not be charged again. The edge emits Vercel-CDN-Cache-Control with bounded shared TTL; Vercel consumes that header, while browser Cache-Control remains no-store. HTML routes are cached static SPA shells, not ISR data pages. Data caching is verified on /api/catalogue.

A separate sanitized private snapshot (21 eligible jobs, 20,513 companies, 1,514,199 compressed bytes) is configured server-side. It excludes contacts and application/career URLs. Actual private Blob retrieval was tested with injected upstream 429 and 503: jobs returned 21; company search returned 24 of 153 matches; repeat jobs was HIT; zero Turso reads. Snapshot eligibility is checked when served, so expired roles are hidden even during an outage. If the snapshot becomes entirely stale, it cannot honestly provide live jobs. This is not a promise of indefinite fresh results without updates.

An integration bug was found in the new metered reader: SDK-style string SELECT calls were rejected before HTTP fetch. String and object statements now both work, with a regression test. The initial failed public request and diagnostic sent no SQL; ledger records this code-proven zero separately from provider-reported counters.

## 5. Crawler preparation — DISABLED

`scripts/catalogue-crawl-dry-run.mts --dry-run --db <local-file> --source <id>` fetches the real source and compares against a read-only local database. An actual Lever run fetched 21 jobs: would-add 0, would-close 0, unchanged 21, would-update 0, writes 0.

Closure policy rejects failed/incomplete crawls, zero results, duplicate IDs and drops greater than 50%. A job must be missing in two consecutive successful accepted crawls before closure. Dry-run does not acquire leases, change missing counters, update source metadata or write jobs.

Production secrets explicitly keep CATALOGUE_UPDATES_ENABLED=false and CATALOGUE_UPDATES_KILL_SWITCH=true. The prepared plan has scheduleInstalled=false and a proposed 12-hour cadence; no cron was installed or enabled. Worker code is deployed but has not been invoked to ingest.

50% and 80% usage thresholds are tested and a CLI produces warning/critical output from supplied measured usage. **An automatic provider usage feed and notification delivery are not wired**, so this is preparation, not an operational alert service. Whole-queue completion within 12 hours is also not proved with the conservative two-source claim limit.

## Failures and next fixes

1. **Cold query budget fails.** Build a slim, eligibility-first public read model and source-scoped counts/date rollups, then remeasure. Current indexed count/date ranges still read historical rows. Avoid claiming indexes alone solved costs.
2. **Search/company facets fail.** Use bounded indexed company search and stored facets rather than company-wide scans; measure each combination. Existing job FTS still has eligibility/count overhead.
3. **Deep pagination fails.** Replace or bound OFFSET traversal with a measured keyset path. Do not expose million-row page depths.
4. **Monthly capacity fails.** Re-run cold suites before another load test. Cache/shared snapshot serving can reduce fills, but cache alone has not passed this model.
5. **Current-load reliability fails.** Remove the timed-out query paths and remeasure cold latency and complete read costs; warm p95 is insufficient.
6. **Backup retention storage and live alert delivery are incomplete.** Provide capacity for seven complete raw backups and a real usage/notification path before enabling updates.
7. **Freshness coverage is incomplete.** Only 21 jobs currently qualify; old OPEN labels do not equal verified openings. Future source validation must ramp safely after capacity and closure gates pass.

## Production request ledger

| # | Check | Status | New rows read | Cache |
|---:|---|---:|---:|---|
| 1 | Turso version-only SELECT | 200 | 0 | — |
| 2 | jobs first | 200 | 0 | MISS |
| 3 | upstream readiness diagnostic | 503 | 0 | — |
| 4 | jobs first | 200 | 2,037 | MISS |
| 5 | jobs repeat | 200 | 0 | HIT |
| 6 | job first | 200 | 11 | MISS |
| 7 | job repeat | 200 | 0 | HIT |
| 8 | company first | 200 | 9 | MISS |
| 9 | company repeat | 200 | 0 | HIT |
| 10 | companies first | 200 | 137 | MISS |
| 11 | companies repeat | 200 | 0 | HIT |
| 12 | C++ search | 200 | 103 | MISS |
| 13 | short query | 200 | 0 | MISS |
| 14 | stale job detail | 200 | 11 | MISS |
| 15 | jobs HTML | 200 | 0 | MISS |
| 16 | job HTML | 200 | 0 | HIT |
| 17 | company HTML | 200 | 0 | HIT |

**Total: 17/20 permitted production checks, 2,308 rows read, zero production job writes.** No retries/load tests or automatic updates were enabled. HTML checks did not execute browser JavaScript.

## Application verification

Build and unit-test results are recorded with the final commit. Passing application checks do not override the failed read-budget and capacity tests. No UI design changes were made.

Final application verification: npm run build passed (TypeScript and catalogue/assistant API checks); 78 test files and 602 unit tests passed. The capacity suite remains failed as reported above.
