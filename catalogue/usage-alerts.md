# Live usage alerts

Telegram is configured privately and the local --test delivered successfully. The bot token and chat ID exist only in gitignored .env.local and encrypted Vercel variables. Resend backup is optional and is not configured.

## Actual origin accounting

Public catalogue reads, private apply-access checks, future ingest/finalize calls and admin backup commands send exact provider rowsRead to the authenticated /api/catalogue-usage endpoint. CDN hits never invoke the origin, so they are not counted again. A persistent request ID deduplicates retries.

The counter uses four small, RLS-protected Supabase tables. No jobs, companies, resumes, user identities or query text are copied into the ledger. Events retain only random request ID, time, action and measured reads. Only the server service role can call the atomic RPC or access these tables. Events keep the current and previous billing month; tiny aggregate totals and alert claims remain. The inspected database was 30,906,035 bytes. A conservative 600k retained events at roughly 256 bytes each would add about 154 MB; this is a storage estimate, not a production load-test measurement. Pause expansion at 400 MB of the 500 MB database allowance and check retention.

This deliberately avoids per-request Blob writes. Blob Hobby includes only 2,000 advanced and 10,000 simple operations, so it is unsuitable as a high-volume request ledger. Jobs and company data stay in Turso.

## Baseline and thresholds

The user supplied a rounded 8.03M monthly reads figure. The starting baseline is conservatively 8,040,000 for December 2026. Subsequent origin costs are measured. It is not an exact reconstruction of pre-ledger usage; reconcile it against the provider dashboard before arming updates and daily during the ramp. Other SQL-console/import activity must also be reported or reconciled. Never add a new provider total on top of already-counted events: a replacement baseline is provider total minus the recorded events up to that cutoff.

The RPC atomically claims 50%, 80% and 95% of the configured 500M cap, once per billing month. Messages contain the total, cap, percentage and top three actions. Before-ledger reads are explicitly labelled before_ledger. Telegram is primary; Resend is tried if configured and Telegram fails. Successful delivery is acknowledged in the claim table. Failed/ambiguous sends stay claimed for manual review rather than automatically duplicating a Telegram message. A new billing month starts at zero new reads.

An unknown/partial provider measurement marks the ledger incomplete and sends an operational alert. Future update calls fail closed while incomplete or at the lower of the 125M launch budget and 80% of the plan cap. No schedule is installed: checks happen on actual origin activity.

## Commands

Run from the repository; never paste or commit credentials.

```powershell
node --env-file=.env.local --import tsx scripts/catalogue-usage-alerts.mts --test
node --env-file=.env.local --env-file=.env.public-ops.local --import tsx scripts/catalogue-usage-alerts.mts --remote --test
node --env-file=.env.local --import tsx scripts/catalogue-usage-alerts.mts --check-wired
```

Tests do not consume monthly threshold claims. Manual JSONL-total sending is retired; there is one production threshold owner. Server-only variables are TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, optional RESEND_API_KEY / ALERT_EMAIL_TO, CATALOGUE_USAGE_SUPABASE_URL / CATALOGUE_USAGE_SUPABASE_SERVICE_KEY, TURSO_READ_BASELINE_MONTH / TURSO_READ_BASELINE and CATALOGUE_ALERT_SECRET. Never use VITE_ prefixes. The hosted source worker receives only the protected endpoint URL/secret, not the Telegram or service-role credentials.
