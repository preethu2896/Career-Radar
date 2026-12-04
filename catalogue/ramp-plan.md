# Manual launch ramp - updates are OFF

No cron, GitHub schedule or automatic dispatcher is installed. Do not run the execution/arming steps until every prerequisite passes and the owner explicitly chooses to start. The R2 historical copy passed download/hash/restore checks on 4 December; the Blob copy is retained. Updates remain OFF.

## Plain-words checklist for the first three days

1. Keep updates OFF while finishing checks. Confirm the phone alert works and both the archive and daily backup can be restored.
2. Choose exactly three small company career feeds: one Lever, one Greenhouse and one Ashby. Check each original careers page. Register only those three after owner approval; do not launch the whole catalogue updater.
3. When the owner explicitly approves the start, run those three feeds twice a day for three days: 05:30 and 17:30 IST. Six clean runs are required. No cron is installed by this change.
4. After each run, check the phone alerts, read/write usage, job totals, and one real posting from each company. The purge step must finish warming jobs, companies and filters before reporting success.
5. After the second good run each day, create the one daily hot backup. Keep seven.
6. Stop immediately if a feed fails/returns zero, drops by more than half, a phone alert or backup fails, cache warming fails, more than 500 jobs change, cycle reads exceed 250k, or the 5,000 eligible-job cap is reached. A missing job closes only after two successful checks miss it.
7. After three clean days, review the numbers with the owner before moving to ten companies; after another three clean days, review again before fifty. This checklist does not enable anything.

## Prerequisites

1. Deploy the tested commit. Confirm the live ledger is healthy and the Telegram test arrives. Reconcile the rounded baseline with current provider usage.
2. Complete the private R2 setup in archive-storage.md. Move the historical archive, download/checksum it and restore-check it before removing its Blob copy. Verify a daily hot backup can restore too.
3. Check that serving uses the eligible-only model, cold list latency at 5k stays below 1.5s, queries stay <=100 reads and the full-cycle projection remains below 125M/month. Confirm the 5k snapshot is below 10,000,000 compressed / 50,000,000 decoded bytes. Stop adding jobs before either snapshot limit is reached; the job-count cap alone does not bound description sizes.
4. Keep exactly one operator/dispatcher running at a time. All the following scripts are manual, not schedules. Keep CATALOGUE_UPDATES_ENABLED=false, CATALOGUE_UPDATES_KILL_SWITCH=true and CATALOGUE_UPDATE_BUDGET_CERTIFIED=false during preparation.

## Prepare the first three sources while gates stay OFF

From the repo, load credentials from private gitignored files. Admin bootstrap creates only derived metadata; it is never called by the worker or a scheduled backup.

```powershell
node --env-file=.env.local --env-file=.env.turso.local --env-file=.env.public-ops.local --import tsx scripts/admin-incremental.mts bootstrap --production
node --env-file=.env.local --env-file=.env.turso.local --env-file=.env.public-ops.local --import tsx scripts/admin-incremental.mts register --production --sources source-00e2fec24ea711a2fe44ebf7,source-017cb0ee7020b8ec41c89831,56bb96fb-75b6-42d1-bf1d-4d7df136fb6f
```

These are the measured Lever tali-ai, Greenhouse justmarkets_tech and Ashby novo sources. Recheck the feeds before choosing them for launch; their measured sizes were 3, 2 and 4. A stale/unavailable feed must not be substituted silently. Verify the registered source count is exactly three.

Create the initial backup replica ONCE with --bootstrap after preparation and before scheduling anything; the production source is read-only in this backup command:

```powershell
node --env-file=.env.local --env-file=.env.turso.local --env-file=.env.public-ops.local --import tsx scripts/daily-hot-backup.mts --production --bootstrap --upload --replica C:/private/hot-replica.sqlite --output-dir C:/private/hot-backups
```

## Owner-controlled start - not executed by this change

Only after the prerequisites pass, the owner manually sets the hosted gates to CATALOGUE_UPDATE_BUDGET_CERTIFIED=true, CATALOGUE_UPDATES_ENABLED=true and CATALOGUE_UPDATES_KILL_SWITCH=false. Set matching local flags; save the existing JOB_SYNC_SECRET and CATALOGUE_SYNC_ENDPOINT privately. The endpoint is the linked project's sync-catalogue function. Do not put secret values in commands or reports; use a private env file with `supabase secrets set --env-file <private-file> --yes`.

For days 1, 2 and 3 run one manual complete cycle at 00:00 and 12:00 UTC (05:30 and 17:30 IST):

```powershell
node --env-file=.env.local --env-file=.env.turso.local --env-file=.env.public-ops.local --import tsx scripts/run-update-cycle.mts --execute --max-sources 3
```

It walks registered-source keyset pages, aborts on failure, and finalizes once at the end. Do not call bootstrap from this path. After each cycle check the provider reads/writes, live ledger, purge queue, source success times and role/company counts. Verify at least one role against each employer's original posting.

After the SECOND successful cycle each UTC day, run the backup once:

```powershell
node --env-file=.env.local --env-file=.env.turso.local --env-file=.env.public-ops.local --import tsx scripts/daily-hot-backup.mts --production --scheduled --restore-latest --upload --replica C:/private/hot-replica.sqlite --output-dir C:/private/hot-backups
```

An ephemeral runner restores the latest verified snapshot before replaying new deltas; it never scans Turso to rebuild a missing replica. Repeating the same day's backup reuses the immutable daily output without another source read. Seven complete daily hot backups are retained; the historical prefix is excluded.

After six clean cycles and three days, select/recheck/register seven more real sources, review the new projection and run the same procedure with --max-sources 10 for at least three more days. Only after those six clean cycles select/register forty more and use --max-sources 50 for at least three days. The 200-source row in the capacity report is a projection, not permission to arm 200. Keep the eligible cap at 5,000 until sharded fallback snapshots are implemented and tested.

## Abort immediately

- Any failed/zero feed, duplicate source IDs or >50% source-count drop: keep existing jobs; investigate. A job closes only after two consecutive successful missing checks.
- More than 500 changed public jobs in a cycle, >250k cycle reads, unexpected count changes, source cursor stall or a mismatch in the registered ramp count: stop before finalize and review. Do not silently run a full rebuild.
- Missing/partial ledger measurements, provider-versus-ledger drift, failed Telegram delivery, >=125M observed/projected launch reads, or >=80% of any account allowance: stop expansion and switch the kill gate on.
- Purge failure: leave the durable retry queued and alert; stop the ramp. Use the admin retry command while updates remain OFF:

```powershell
node --env-file=.env.local --env-file=.env.turso.local --env-file=.env.public-ops.local --import tsx scripts/retry-catalogue-purge.mts --production
```

- Backup checksum/restore failure, an unfinished source cycle, public snapshot over its size limits or a 5k cap alert: do not advance. Never close jobs just because a crawl failed.

To stop: manually set CATALOGUE_UPDATES_ENABLED=false and CATALOGUE_UPDATES_KILL_SWITCH=true with the Supabase CLI/private env file. Leave budget certification false until the cause is fixed and measured. No code here enables those flags. Resume only after a fresh healthy test cycle and explicit owner decision.
