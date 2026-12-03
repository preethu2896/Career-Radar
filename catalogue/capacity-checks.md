# Capacity and disabled update operations

See [measured report](capacity-report-20261203-hot.md) and its 200-path JSON artifacts. Production browsing uses eligible-only hot tables. Historical descriptions never enter list/FTS queries.

## Local checks and rebuild

Use a local libSQL server restored from the real archive. Never load production credentials for these commands. The scripts reject remote endpoints.

```powershell
node --import tsx scripts/rebuild-public-catalogue.mts --endpoint http://127.0.0.1:18080 --output rebuild.json
node --import tsx scripts/capacity-queries.mts http://127.0.0.1:18080 <ISO-clock> queries.json 21
node --import tsx scripts/capacity-load.mts http://127.0.0.1:18080 <ISO-clock> load.json
```

Rebuild is one-command, transactional and idempotent. --clock fixes time. --local-scenario 5000 (also 20000/50000) explicitly simulates freshness of real archive rows locally; never publish stress scenarios. Query checks measure provider rows_read, bytes and EXPLAIN plans. Failure: >100 reads or historical job scans. Signed cursor depth is 20; nonzero offsets are rejected.

Shared public cache TTL is 12h, capped by expiry, with authenticated tag purge after explicit whole-cycle finalization. Browser reuse is at most 30s. HTML is a static SPA, not ISR. Snapshot fallback handles 429/outage. The exporter is hot-only and rejects >10 MB compressed output; large fallback snapshots still need sharding.

## Backups

The historical archive remains private off Turso indefinitely. Do not re-upload or purge it. Rolling backups contain only hot jobs/details/companies, membership sets/state/sequence and public metadata.

```powershell
node --import tsx scripts/backup-hot-catalogue.mts --endpoint http://127.0.0.1:18080 --output C:/private/hot.jsonl.gz
node --import tsx scripts/restore-hot-backup.mts C:/private/hot.jsonl.gz
node --env-file=.env.backup.local --import tsx scripts/store-hot-backup.mts C:/private/hot.jsonl.gz
node --env-file=.env.backup.local scripts/retain-catalogue-backups.mjs
```

Restore creates a new scratch SQLite file, verifies checksum/integrity/counts and writes the report required by uploader. Initial bounded publication also captures a complete SQL-replay hot backup without a second scan. Retention previews by default; --apply prunes only older catalogue-hot-backups/<id>/catalogue.jsonl.gz objects, keeping seven. Historical catalogue-backups/ is excluded. Seven 50k backups plus history exceed the current free 1 GB storage. No upgrade or charge was enabled.

## Updates remain off

Keep CATALOGUE_UPDATES_ENABLED=false, CATALOGUE_UPDATES_KILL_SWITCH=true and CATALOGUE_UPDATE_BUDGET_CERTIFIED=false/unset. update-plan.json is preparation, not a schedule. Ingest defers hot publication until explicit ?finalize=1, which rebuilds once at cycle end and purges the tag. Do not invoke a normal/finalize production crawl during an audit.

```powershell
node --import tsx scripts/catalogue-crawl-dry-run.mts --dry-run --db C:/private/restored.sqlite --source <source-id>
```

Dry run opens the DB read-only, fetches/diffs and prints would-add/update/close/unchanged. Failed or zero feeds, duplicate IDs and >50% drops require review. Closure requires two successful missing checks. Source expiry hides jobs immediately on reads; explicit maintenance prunes HOT rows only, retaining historical jobs. Disabled updates can eventually leave no fresh jobs; snapshots must not revive stale ones.

Before arming: measure full changed-source queue/read/write costs, provide sufficient private storage and large snapshot shards, verify hosted purge, and configure a complete usage ledger plus real alert delivery. See [usage-alerts.md](usage-alerts.md). No schedule was installed.
