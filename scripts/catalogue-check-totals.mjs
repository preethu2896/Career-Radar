import { MeteredTurso } from "./catalogue-maintenance.mjs";
// Prepared summaries only: this check never scans the jobs table or repairs data.
if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN)
  throw Error("EXISTING_TURSO_ENV_REQUIRED");
const db = new MeteredTurso({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
  maxReads: 100000,
  maxWrites: 1,
});
const flag = await db.execute(
  "SELECT value FROM catalogue_meta WHERE key='filter_counts'",
);
if (flag.rows[0]?.value !== "source-facets-v1")
  throw Error("PREPARED_TOTALS_NOT_ACTIVE");
const result = await db.execute(
  `SELECT s.id,s.snapshot_count,coalesce(t.n,0) AS prepared_count FROM catalogue_sources s LEFT JOIN (SELECT source_id,sum(n) AS n FROM catalogue_filter_counts GROUP BY source_id) t ON t.source_id=s.id WHERE s.snapshot_count!=coalesce(t.n,0)`,
);
console.log(
  JSON.stringify({
    checkedAt: new Date().toISOString(),
    consistent: !result.rows.length,
    mismatches: result.rows,
    metrics: db.summary(),
    changed: false,
  }),
);
if (result.rows.length) process.exitCode = 1;
