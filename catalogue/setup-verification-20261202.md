# Catalogue setup verification — 2 December 2026

## Result

Prepared daily/filter totals and indexed skill aliases are active. All three small live source comparisons matched. The read-only all-source consistency check found zero mismatches. Automatic updates remain disabled.

The single Turso job pass also produced a private gzip JSONL backup containing 272,227 job records, 20,513 companies, 15,142 sources and the catalogue metadata. These are stored records, not a claim that all historical jobs are currently verified open.

Backup: 685,817,808 bytes. SHA-256: `9112b9e2f3b1b67f99b4fdc6af8d776614b1d0d052a63b88189fbc69022adc47`. Authenticated download matched the hash; a full local restore passed row-count and foreign-key checks. An unauthenticated request to the actual backup returned HTTP 403. The backup URL and contents are not published in this record.

## Measured reads

| Input | Provider rows read | Results |
|---|---:|---:|
| `a` | 0 | Guidance, no query |
| `%` | 0 | Guidance, no query |
| `_` | 0 | Guidance, no query |
| `c++` | 95 | 0 current matches |
| `c#` | 95 | 0 current matches |
| `.net` | 95 | 0 current matches |
| Empty browse | 1,889 | 21 |

An initial C++ check cost 68,935 reads and failed the original 50,000 ceiling. It did not activate the flags. The corrected query probes the small verified catalogue before stale FTS matches; the same ceiling then passed. The large-catalogue path remains FTS-driven and needs broader traffic testing before launch.

A repeated completed invocation used 6 reads and zero writes, with no scan or rebuild. The all-source consistency check used 83,147 reads and zero writes; it checks prepared summaries against source snapshot counts, without scanning jobs.

## Run accounting and recovery

All reported statement metrics come from Turso HTTP `rows_read` and `rows_written`, not affected/returned row counts.

| Phase with a received provider response | Rows read | Rows written |
|---|---:|---:|
| Backup pass and safe failure cleanup | 313,516 | 2 |
| Prepared totals, aliases, samples and rejected original C++ test | 122,625 | 530,145 |
| Successful final verification and activation | 2,792 | 9 |
| All-source consistency check | 83,147 | 0 |
| Idempotence check | 6 | 0 |

The first schema transaction exceeded the client's 45-second timeout but later committed. Its exact response metrics were lost. The dashboard increase observed afterward was 1,769,624 reads and 857,747 writes; dashboard figures can include other traffic and are not substituted for exact statement metrics. Reviewed continuations reserved earlier usage conservatively instead of rebuilding the indexes. Including final checks, conservative budget accounting was 2,685,945 reads and 1,550,009 writes, below the approved 5,000,000 / 3,000,000 limits. That accounting is a reserve, not a claim that the complete run had an exact measured total.

The restore reader initially split valid Unicode line separators in employer text. A regression test and LF-only JSONL reader corrected it. Recovery used the existing downloaded backup; jobs were never scanned from Turso a second time. Source snapshots and revision guards were checked before continuing.

## Keeping totals correct

Triggers maintain totals transactionally. The ingest writer rejects count drift before commit. The read-only `scripts/catalogue-check-totals.mjs` check is ready for use after ingest batches and daily when updates are enabled. No schedule was activated.

594 tests passed; production builds passed. Backend catalogue and ingest code were deployed without invoking ingestion. This work did not add jobs, publish contacts or redesign the website. A private recovery backup is now available; automatic public fallback during a database outage remains future work.
