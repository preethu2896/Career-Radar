# Catalogue maintenance

The public catalogue stays in Turso. Private accounts and resumes stay in Supabase. Backups contain employer records and must remain in private storage.

## One-time setup

1. Observe the current Turso dashboard usage, then obtain indexed first/last row bounds and a dated usage proof. The runner requires substantial remaining allowance and rejects proof older than one hour.
2. Load the existing private environment files and run `scripts/guarded-catalogue-setup.mts` using Node with `--import tsx`, `--apply` and `--usage-proof <file>`.
3. Index building additionally requires `--allow-index-builds`. It incurs separate passes and requires the operator to review that cost first.
4. Companies, sources and jobs are streamed in rowid batches. The one jobs pass feeds both gzip JSONL backup and prepared totals. The private backup is downloaded, hashed and restored locally before activation.
5. Three source samples and actual provider read metrics are checked before the metadata flags are enabled atomically.

The normal limits are 5,000,000 reads and 3,000,000 writes. Metrics come from Turso HTTP `rows_read` / `rows_written`, never `rowsAffected`. A statement's charge is known only after its response. Do not treat an HTTP timeout as a rollback: the server can finish and commit after the client disconnects. Check metadata and usage before doing anything further. Never blindly rerun.

A reviewed continuation accepts `--resume-reviewed <run-id>` only for a PREPARING run with revision zero and empty prepared tables. It verifies existing schema instead of rebuilding indexes. This recovery path conservatively reserves 2,000,000 reads and 1,000,000 writes for the preceding timed-out operation and reduces its own remaining budget accordingly. Only use it after confirming that the earlier usage fits those reserves; otherwise stop and review the budget explicitly. Each continuation uses a unique private probe path.

A COMPLETE marker makes subsequent invocations skip the scan. A failed/incomplete run otherwise requires manual review. Local run records include stage metrics and backup verification; they belong outside source control. Set `VERCEL_CLI_PATH` if the global Vercel CLI is not in the default Windows npm location.

## Keeping totals correct

Database triggers maintain counts/days during inserts, changes, closures and deletions in the same transaction. The ingest writer additionally compares that source's prepared count with its snapshot length before committing; a mismatch rolls back the ingest.

Run `node --env-file=.env.turso.local scripts/catalogue-check-totals.mjs` for a read-only consistency check against source snapshot counts. It reads prepared summaries, never scans job descriptions, and reports mismatches without automatically deleting or repairing jobs. Run this after each ingest batch and daily once automatic updates are enabled. Scheduling remains disabled for now.

Short/symbol-only searches return guidance with zero SQL calls. Empty search is ordinary browsing. C++/C#/.NET use indexed aliases only after the alias backfill marker is active. Future ingest writes include aliases.

This backup is a private recovery artifact. It is not an automatic public outage fallback, and preparing totals does not verify that historical roles are still open.

## Recovering from a verified backup

`--verified-recovery <private-file>` is an explicit operator-reviewed continuation, not an automatic retry. The recovery bundle must refer to a downloaded backup whose SHA-256 matches and whose full local restore passed. It reconstructs summaries from that same backup, confirms source IDs, snapshot counts, enabled states and success timestamps still match the database, and requires empty prepared tables plus unchanged ownership/revision. It never scans jobs again or uploads another backup. The reviewed recovery used here reserves 2,400,000 reads and 1,010,000 writes for earlier work before setting its remaining budgets. Review those reserves before using this path for any other incident.

JSONL records are split only at LF. Employer text can legally contain Unicode U+2028/U+2029 inside JSON strings; a general-purpose line reader can split those incorrectly. The restore test covers that case. A failure now retains revision guards for review instead of leaving an unobserved gap.
