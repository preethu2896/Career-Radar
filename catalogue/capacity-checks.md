# Capacity checks and disabled update preparation

No production job records may be changed by these tools. `capacity-queries.mts` and `capacity-load.mts` reject non-localhost endpoints and use a dummy local token. The caller must supply a real restored backup, its derived schema/indexes, and an explicit scenario clock. Do not load production environment files for these commands.

- `node --import tsx scripts/capacity-queries.mts http://127.0.0.1:18080 <ISO-clock> <output.json>` records provider `rows_read` and EXPLAIN plans for each path. Each request gets a cold count-cache scope. It exits nonzero if any jobs-table SCAN, read count above 100, or execution failure occurs. Readiness metadata is included; guarded short/symbol searches bypass it. A timed-out query has only a known partial read count and fails.
- `node --import tsx scripts/capacity-load.mts http://127.0.0.1:18080 <ISO-clock> <public-snapshot.json.gz> <output.json>` runs autocannon for 30 seconds at 20 connections with a rotating 60/25/10/5 mix. The actual received mix and true cache-HIT headers are counted. Client response-time samples supply p95. Pending SQL is allowed to drain; unknown query charges prevent a budget pass.
- The monthly target is 1,000 daily users × 10 requests × 30 days = 300,000 requests. A pass requires less than 125,000,000 reads, 25% of a 500,000,000 allowance. The report includes both short-run scaling and hourly reloading of its shared working set; cached burst numbers alone are not a monthly proof. It is not a guarantee for more unique query keys or a production latency result.

The public fallback snapshot is separate from the raw private backup. Export it from a local copy using `export-public-snapshot.mts`. The exporter uses a field allowlist, excludes employer destinations and contacts, and includes only current OPEN jobs. Job freshness is checked again when the snapshot is served. `CATALOGUE_FALLBACK_URL` is server-only and points to private Blob storage. Never point it at the raw backup. Paid access checks are never cached or served from a snapshot.

Public API results use one-hour shared caching, capped by each job's remaining 72-hour eligibility. HTML routes are static SPA shells, not ISR pages. Repeat data requests can reuse the CDN/worker response without Turso. `X-Catalogue-Rows-Read` reports exact successful origin reads; `X-Catalogue-Cache` distinguishes worker HIT/MISS/FALLBACK. A Vercel CDN HIT has zero new origin reads even if the cached response still contains the original origin-read header. Missing/error measurements must be reported as unknown, not zero.

## Backup retention

`node --env-file=.env.backup.local scripts/retain-catalogue-backups.mjs` previews keep-last-seven retention. `--apply` prunes only older matching `catalogue-backups/<id>/catalogue.jsonl.gz` objects after checking the newest retained object. It never touches jobs, probes or public snapshots. Run it after a newly verified backup; no retention cron is installed. Seven current-sized copies need 4,800,724,656 bytes. The current 1 GB free Blob allowance cannot hold that set, so a larger off-Turso backup store is a readiness requirement. No upgrade or deletion was performed.

## Updates remain disabled

`catalogue/update-plan.json` describes 00:00 and 12:00 UTC targets, not an installed schedule. Both `CATALOGUE_UPDATES_ENABLED=false` and `CATALOGUE_UPDATES_KILL_SWITCH=true` are set in the hosted worker. No cron/workflow schedule was added.

For a real employer feed dry run, use:

`node --import tsx scripts/catalogue-crawl-dry-run.mts --dry-run --db <local.sqlite> --source <source-id>`

The database opens read-only. It fetches a complete ATS feed, checks plausibility and compares hashes/IDs, printing would-add, would-close, would-update, unchanged and first-missing counts. Remote worker `dryRun=1` also bypasses leases, throttle metadata, error updates, writer calls and worker metadata writes. Never invoke the normal production update path during a capacity audit.

Zero results, failed crawls, duplicate IDs or a drop greater than 50% require review. Missing jobs close only after two successful missing checks. Source refresh targets are 12 hours, but the worker claims only two sources at a time: whole-queue coverage/runtime must be tested before any twice-daily dispatcher is armed.

Usage thresholds are tested at 250 million (50%) and 400 million (80%). `catalogue-usage-alerts.mts --rows-read <provider-observed-total>` emits structured alerts; the worker can log thresholds using `TURSO_MONTHLY_ROWS_READ`. A current provider usage feed/monitor still needs wiring before enabling updates. These are not live email alerts, and no notification schedule was created.
