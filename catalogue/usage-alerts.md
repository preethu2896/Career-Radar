# Read-budget alerts

No cron/updates are enabled. Alerts use a complete measured ledger; they never query Turso.

## Private environment setup

Set variables in a gitignored `.env.alerts.local`, and Vercel Project Settings / Environment Variables. Never use VITE_ prefixes, paste credentials into chat, or commit them.

- TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID: primary delivery.
- RESEND_API_KEY and ALERT_EMAIL_TO: fallback on Telegram failure.
- Optional ALERT_EMAIL_FROM: verified sender. The default onboarding@resend.dev can only reach your Resend account recipient until a sender/domain is verified.
- TURSO_MONTHLY_READ_CAP=500000000.
- Hosted sender: CATALOGUE_ALERT_ENDPOINT=https://<site>/api/catalogue-alerts and CATALOGUE_ALERT_SECRET (a private random secret). Existing BLOB_READ_WRITE_TOKEN stores durable claims. Redeploy after setting Vercel variables.

Protected endpoint/purge secrets are configured privately. The Telegram/Resend credentials are currently absent: the hosted test returned 503 / ALERT_CHANNELS_NOT_CONFIGURED. No real message has been sent.

```powershell
node --env-file=.env.alerts.local --import tsx scripts/catalogue-usage-alerts.mts --test
```

Add `--remote --test` to test the hosted sender. Tests do not consume monthly claims.

## Ledger and thresholds

Export complete origin catalogue_read_usage logs, private-access reads, and measured ingest/maintenance/backup reads into JSONL:

```json
{
  "at": "2026-12-03T12:00:00Z",
  "requestId": "unique-origin-id",
  "action": "jobs",
  "rowsRead": 55
}
```

Include the entire billing month. Request IDs deduplicate log exports. Never count cached origin-read headers again on CDN HITs. Unknown/partial costs must be reconciled with provider usage, never entered as zero. The runner rejects partial entries. UTC calendar months match the observed reset; confirm if the provider billing cycle changes.

```powershell
node --env-file=.env.alerts.local --import tsx scripts/catalogue-usage-alerts.mts --ledger C:/private/reads.jsonl --state C:/private/alert-claims.json --month 2026-12
```

Or use `--remote` instead of local state for the protected Vercel sender and private Blob claims. Choose ONE state owner; independent local/remote stores can send duplicate alerts. Local state needs persistent storage, not Vercel /tmp.

At 50%, 80% and 95%, messages include rows, cap, percentage and top three endpoints. Telegram is first; Resend is fallback. Each threshold is claimed BEFORE sending, once per month. Failed/interrupted sends stay claimed to prevent automatic duplicates. Review delivery manually before clearing a pending claim to retry. No scheduled checker or log drain was enabled. Complete usage-feed wiring and live delivery testing remain launch gates.
