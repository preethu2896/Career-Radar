# Private archive and daily hot backups

The existing 685,817,808-byte historical archive remains verified in private Vercel Blob. It has NOT been moved yet: R2/B2 credentials are not configured. No old copy was deleted.

## R2 setup

1. In Cloudflare R2 create careerradar-backups. Leave r2.dev and custom-domain public access disabled.
2. Create a bucket-scoped object read/write API token. Store ARCHIVE_S3_ENDPOINT, ARCHIVE_S3_BUCKET, ARCHIVE_S3_ACCESS_KEY_ID and ARCHIVE_S3_SECRET_ACCESS_KEY only in gitignored .env.local. The endpoint is the account's R2 S3 endpoint. Use ARCHIVE_S3_REGION=auto. Do not paste credentials into chat.
3. Configure a bucket lock/retention rule on historical-immutable/ if storage-enforced immutability is required. The script itself uses a content-addressed key and refuses conflicting content; an application guard is not a substitute for bucket lock.
4. R2 Standard includes 10 GB-month storage, 1M Class A and 10M Class B operations, with free egress. Cloudflare may require billing setup. This change has not upgraded a plan or enabled charges.

## Historical move, only after setup

Run move-historical-archive.mts with --archive <the verified local gzip> --scratch <a NEW private scratch folder>, loading .env.local. It checks the known SHA-256, uploads one content-addressed object, downloads it, rechecks the hash, restores all four historical tables and verifies counts/foreign keys. The known checksum is 9112b9e2f3b1b67f99b4fdc6af8d776614b1d0d052a63b88189fbc69022adc47; expected rows are jobs 272227, companies 20513, sources 15142, metadata 6. Do not run with an existing scratch target or retry blindly.

Only after all checks succeed may --remove-blob-after-verified --old-blob-path catalogue-backups/a00dbf21-be08-4233-99fc-aa6714f2cdd8/catalogue.jsonl.gz remove the old Blob object. The local validation copy can remain private. No historical job rows are purged from Turso.

## Daily hot backup

The initial replica is an explicit one-time bootstrap. Afterwards each daily backup reads only new change-log records. It refuses an unfinished cycle, takes a consistent source read transaction, releases it before expensive local replay, and builds a standalone compressed backup from the private local replica. A missing replica is restored from the previous private daily backup; it never triggers a scheduled Turso bootstrap.

Exactly one output per UTC day; repeat runs verify/reuse that file without source queries. Keep seven complete hot-daily/YYYY-MM-DD/catalogue.jsonl.gz objects. Historical objects use a separate prefix and are never selected for pruning. The release 5k hot backup was about 13.8 MB; seven use about 97 MB. Current snapshot fallback is a separate sanitized public-format file (about 8.97 MB compressed / 33.77 MB decoded), not the raw backup.

Journal retention must remain long enough to replay from the oldest of the seven retained daily cursors. Review it with storage usage during the ramp; do not delete change records newer than that cursor. No historical purge, backup cron or update cron was installed.
