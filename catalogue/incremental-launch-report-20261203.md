# Incremental launch report - 3 December 2026

## Status

Production updates remain OFF. Kill switch remains ON. Budget certification remains false. No cron/automatic dispatcher was installed and no production job/company/source content was changed. Jobs and companies stay in Turso; only small operational usage counters were added privately in Supabase.

**R2 archive move is not complete:** credentials/bucket setup are still missing. The verified historical copy remains in private Blob and was not deleted. Do not enable the ramp until the archive move passes.

## Incremental hot model and backup costs

Exact local libSQL provider rows_read/rows_written; real archive rows, simulated freshness only in the isolated 5k cost fixture. Title/location/workplace edits are controlled local cost fixtures on existing IDs, never production postings. The one-time setup is not part of the scheduled path.

| Stage | Reads | Writes | Notes |
|---|---:|---:|---|
| backup replica bootstrap | 79012 | 0 |  |
| daily backup baseline | 3 | 0 | 0 |
| steady unchanged finalize | 2 | 0 | 0 |
| 1% queue | 0 | 100 |  |
| 1% finalize | 163 | 250 | 50 |
| 1% purge | 3 | 1 |  |
| 1% daily incremental backup | 8 | 0 | 6 |
| 10% queue | 0 | 1000 |  |
| 10% finalize | 1522 | 2068 | 500 |
| 10% purge | 3 | 1 |  |
| 10% daily incremental backup | 17 | 0 | 15 |
| unchanged finalize after changes | 2 | 0 | 0 |
| next-day unchanged backup | 3 | 0 | 0 |
| same-day backup rerun | 0 | 0 |  |

The release 1% publication plus queue costs 163 reads / 350 writes; 10% costs 1,522 reads / 3,068 writes. A richer earlier location/index change shape measured 260 / 845 and 2,132 / 5,383 respectively; the projection uses the higher measured publication cost. The queue itself writes only changed job payloads. Unchanged hot finalize costs **2 reads / 0 writes**; a next-day unchanged backup costs **3 reads / 0 writes**; same-day rerun costs **0 / 0**. Live source heartbeats are separate and are not dishonestly reported as zero writes.

The one-time incremental setup read 82,290 rows / wrote 2,751. The backup-replica bootstrap is also explicit (79,012 reads in the release scenario). A fresh full bootstrap on 5,000 real archived rows measured 570,742 reads / 112,725 writes in 86.4 seconds; it is one-time work, not part of any scheduled cycle. Missing setup or missing backup replica cannot trigger a scheduled scan: those paths fail closed.

Only changed hot rows/details, affected company metadata and changed membership sets are written. The bounded slim-index checkpoint is recalculated in memory and written once when membership/content changes. This is not zero CPU or zero transfer: release 1%/10% finalization took roughly 15/22 seconds on the local machine. It does not scan historical jobs. The 5k cap bounds this in-memory work.

Freshness is source-level, staged until finalization and read independently of job bodies. First-time verification and re-verification after expiry republish unchanged genuine roles when needed. This fixes a real recovery bug found by the historical-source test. Public sorting uses the updated check times. Failed/zero feeds and >50% drops are rejected; first misses stay open, second successful misses close; original historical rows are retained. A job cap rejection happens before raw writes and again inside the transaction.

## Real full ingest cycles

These are actual public Lever tali-ai, Greenhouse justmarkets_tech and Ashby novo responses, compared with their nine real historical records in a separate local DB. All three cycles refetched the feeds. Purge is exercised against a local HTTP simulation; the previous hosted tag-purge check is separate. No production ingest/load test ran.

| Stage | Reads | Writes | ms | Outcome |
|---|---:|---:|---:|---|
| explicit empty hot bootstrap | 28 | 49 | 780 | 0 jobs |
| explicit incremental bootstrap | 16 | 22 | 295 | 0 jobs |
| LEVER explicit registration | 6 | 4 | 138 | 3 jobs |
| GREENHOUSE explicit registration | 6 | 4 | 135 | 3 jobs |
| ASHBY explicit registration | 7 | 4 | 123 | 3 jobs |
| LEVER fetch cycle 1 | 0 | 0 | 2122 | 3 jobs |
| LEVER diff/apply cycle 1 | 11 | 13 | 268 | 3 public changes; 0 raw job writes; 0 would-close |
| GREENHOUSE fetch cycle 1 | 0 | 0 | 391 | 2 jobs |
| GREENHOUSE diff/apply cycle 1 | 17 | 60 | 248 | 2 public changes; 3 raw job writes; 0 would-close |
| ASHBY fetch cycle 1 | 0 | 0 | 385 | 4 jobs |
| ASHBY diff/apply cycle 1 | 19 | 36 | 283 | 4 public changes; 1 raw job writes; 0 would-close |
| finalize cycle 1 | 47 | 475 | 539 | 9 eligible jobs |
| purge cycle 1 | 3 | 1 | 425 | 1 purge sent |
| LEVER fetch cycle 2 | 0 | 0 | 338 | 3 jobs |
| LEVER diff/apply cycle 2 | 6 | 6 | 206 | 0 public changes; 0 raw job writes; 0 would-close |
| GREENHOUSE fetch cycle 2 | 0 | 0 | 364 | 2 jobs |
| GREENHOUSE diff/apply cycle 2 | 13 | 41 | 187 | 2 public changes; 2 raw job writes; 2 would-close |
| ASHBY fetch cycle 2 | 0 | 0 | 74 | 4 jobs |
| ASHBY diff/apply cycle 2 | 6 | 6 | 127 | 0 public changes; 0 raw job writes; 0 would-close |
| finalize cycle 2 | 12 | 11 | 171 | 9 eligible jobs |
| purge cycle 2 | 3 | 1 | 45 | 1 purge sent |
| LEVER fetch cycle 3 | 0 | 0 | 812 | 3 jobs |
| LEVER diff/apply cycle 3 | 6 | 6 | 115 | 0 public changes; 0 raw job writes; 0 would-close |
| GREENHOUSE fetch cycle 3 | 0 | 0 | 394 | 2 jobs |
| GREENHOUSE diff/apply cycle 3 | 6 | 6 | 101 | 0 public changes; 0 raw job writes; 0 would-close |
| ASHBY fetch cycle 3 | 0 | 0 | 59 | 4 jobs |
| ASHBY diff/apply cycle 3 | 6 | 6 | 119 | 0 public changes; 0 raw job writes; 0 would-close |
| finalize cycle 3 | 4 | 5 | 97 | 0 public changes; 0 raw job writes |
| purge cycle 3 | 3 | 1 | 42 | 1 purge sent |

The historical test recovered all **9** currently returned roles, added two genuine new IDs and closed two old Greenhouse postings only after the second successful missing check. The final steady cycle measured **25 reads / 24 metadata writes across three sources**, with zero job-row writes. A controlled update of one existing real row measured **12 reads / 26 writes**, then the official feed was restored. Claiming is separately measured below and included in the projection.

| Registered real sources | Claim requests | Reads | Writes |
|---:|---:|---:|---:|
| 3 | 3 | 30 | 6 |
| 10 | 6 | 89 | 20 |
| 50 | 26 | 429 | 100 |
| 200 | 101 | 1704 | 400 |

## Monthly read projection

1,000 daily users x 10 requests x 30 days = 300,000 serving requests. Budget every serving request at 100 reads, even with no cache hits: 30M/month. Add the conservative existing 8.04M baseline. Updates are 60 runs/month; backups are **30**, not 60.

The conservative model adds measured claim reads; 10 reads/source for unchanged work plus worker bookkeeping; 100 reads per changed raw job (above the measured one-row case); up to two pending-delta passes per changed source (2 x sources x changed jobs); the higher measured finalize cost; purge and daily journal reads. It is an accounting envelope, not a measured 200-company live crawl. Workloads beyond 500 changed jobs/cycle or snapshot limits require review.

| Sources | Changed jobs/cycle | Cycle read envelope | Daily backup reads | Maintenance/month | Total incl. serving + baseline | <125M |
|---:|---:|---:|---:|---:|---:|---|
| 10 | 0 | 206 | 26 | 13,140 | 38,053,140 | PASS |
| 10 | 50 | 6,462 | 63 | 389,610 | 38,429,610 | PASS |
| 10 | 500 | 62,334 | 63 | 3,741,930 | 41,781,930 | PASS |
| 50 | 0 | 986 | 106 | 62,340 | 38,102,340 | PASS |
| 50 | 50 | 11,242 | 144 | 678,840 | 38,718,840 | PASS |
| 50 | 500 | 103,114 | 144 | 6,191,160 | 44,231,160 | PASS |
| 200 | 0 | 3,911 | 406 | 246,840 | 38,286,840 | PASS |
| 200 | 50 | 29,167 | 450 | 1,763,520 | 39,803,520 | PASS |
| 200 | 500 | 256,039 | 450 | 15,375,840 | 53,415,840 | PASS |

One-time initial bootstrap/setup is extra; it must not repeat per cycle. These projections do not certify arbitrary ATS schemas, unbounded search traffic, much larger descriptions or a new job universe. Real alerts and ramp aborts remain necessary. The conservative 200-source / 10% envelope exceeds the manual runner's 250k per-cycle abort limit; that worst case would stop for review even though its monthly estimate passes. The three test cycles were immediate functional checks, not the required three-day launch ramp. Raw writes vary with FTS/index changes; measured hot/queue and source writes above must be watched against the separate 10M write cap.

## Region and cold latency

Vercel project metadata confirmed **iad1 (Virginia)**; Turso is **aws-ap-south-1 (Mumbai)**. vercel.json now selects **bom1 (Mumbai)**. The deployed Vercel metadata and execution headers confirmed bom1; the direct Supabase response confirmed ap-south-1. See hosted-checks.json. The local 5k read test has no shared decoded-index cache and includes readiness metadata. Five samples/path:

| Path | p95 ms (five samples) | Max reads | <1.5s |
|---|---:|---:|---|
| list | 551 | 59 | PASS |
| company-sorted list | 382 | 59 | PASS |
| filter | 342 | 60 | PASS |
| search | 337 | 60 | PASS |
| job | 63 | 12 | PASS |
| company | 47 | 11 | PASS |

Packing shared source clocks reduced a cold list response from about 776 KB to 502 KB. Scoped job/company freshness reads avoid downloading the entire clock map. An earlier uncompressed run had 2.7s/2.1s list outliers; those are retained in the evidence rather than hidden. The final local default-list p95 was 551 ms; this is not a production 5k load test. The full 50-path cold query suite passed with maximum 61 reads and no historical job scans.

## Backups and remaining storage step

Seven release hot backups need about 97 MB. The 5k public-format fallback is a separate 8,972,691-byte gzip / 33,772,355-byte decoded snapshot, below the current 10,000,000 / 50,000,000 limits. Description growth can still exceed those limits before 5k jobs: check size during the ramp. The launch cap is enforced at 5,000 eligible jobs; it is not a license to publish unverified archive rows.

Daily backups use a consistent finalized cut, changed journal records and a private local replica. An unfinished cycle is rejected. A missing replica is recovered from the prior verified daily backup, not a Turso scan. Independent daily snapshots keep the last seven. Restore results and checksums are in backup-restore-release.json: 2,851 ms, checksum verified, 5,000 jobs / 2,729 companies restored.

The historical archive hash remains 9112b9e2f3b1b67f99b4fdc6af8d776614b1d0d052a63b88189fbc69022adc47. Its prior off-Turso restore passed. R2 upload/download/restore cannot be honestly claimed until bucket credentials are configured. The migration script is ready; old Blob deletion is allowed only after all verification passes. No historical Turso data was purged.

## Alerts, retry and launch gates

Telegram credentials were saved only to gitignored .env.local and encrypted Vercel variables. --test delivered successfully. Resend is optional and not configured. Private Postgres counters and monthly threshold claims are atomic and deduplicate delivery retries. Unknown costs block updates and raise an operational alert. See usage-alerts.md for the conservative baseline and retention. Blob per-request logging was rejected because its free operation allowance was too small.

The purge outbox is committed with publication. Failures are retained with backoff and an alert; success alone removes the work. An explicit admin retry command works with update gates OFF. No retry cron was installed.

**Do not arm updates yet.** Finish the R2 archive move, investigate the hosted first-cold latency failure, review the final commit and execute the owner-controlled 3-source / 3-day ramp in ramp-plan.md. Then 10, then 50, each after clean measured cycles. No automatic enabling is performed by this change.

## Final hosted checks and remaining failure

Vercel and both Supabase functions deployed successfully. Eight light browse requests plus one disabled-worker check, three zero-read hosted-ledger checks and one Telegram test totalled 13 hosted function requests. **Production Turso reads: 67**, exactly matched by the live ledger increase from 8,040,000 to 8,040,067. No production job changes and no production load test. The worker returned 423 / disabled before any SQL.

| Hosted path | First measured ms | Reads | Repeat ms | Repeat reads | Status |
|---|---:|---:|---:|---:|---|
| list | 3808 | 48 | 278 | 0 | First hosted cold request FAILS <1.5s |
| job | 616 | 7 | 59 | 0 | PASS for these samples |
| company | 103 | 6 | 228 | 0 | PASS for these samples |

All three repeated paths were CDN HITs. Vercel consumes its CDN-specific cache header, so its absence on the browser response is not a missing-cache failure; actual HIT behaviour and zero additional origin reads were checked. This tiny sample does not prove a >90% production cache hit ratio or hosted p95. Current production has 21 eligible jobs, not the isolated 5k stress fixture. The regional mismatch is fixed, but the 3.8s first request means a fully cold hosted request is **not certified**. Proposed next fix: trace the first origin hop and startup time, then measure a prepublished, freshness-bounded public snapshot for default browse to avoid serial function/database startup. Do not claim that proposal fixed until measured.

625 tests in 83 files passed; TypeScript/API and frontend production builds passed. Secret scans of staged source and frontend output passed. Hosted Telegram --test delivered; Resend remains unconfigured by choice. Private R2 archive migration and its remote restore proof remain blocked on storage setup. The owner-controlled ramp has not started.
