import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { collectFeed } from "../supabase/functions/_shared/jobFeeds.ts";
import { planCrawl } from "../supabase/functions/_shared/catalogueCrawlPlan.ts";
import { hash } from "../supabase/functions/_shared/catalogueWriter.ts";
const arg = (k: string) => process.argv[process.argv.indexOf(k) + 1];
if (
  !process.argv.includes("--dry-run") ||
  !process.argv.includes("--db") ||
  !process.argv.includes("--source")
)
  throw Error("Usage: --dry-run --db <local.sqlite> --source <id>");
const file = arg("--db");
if (/^(?:https?|libsql):/i.test(file!)) throw Error("LOCAL_FILE_ONLY");
const db = new DatabaseSync(resolve(file!), { readOnly: true });
db.exec("PRAGMA query_only=ON");
try {
  const source: any = db
    .prepare(
      "SELECT s.*,c.name AS company_name FROM catalogue_sources s JOIN catalogue_companies c ON c.id=s.company_id WHERE s.id=?",
    )
    .get(arg("--source")!);
  if (!source) throw Error("SOURCE_NOT_FOUND");
  source.source_urls = JSON.parse(source.source_urls);
  source.discovery_roots = JSON.parse(source.discovery_roots);
  const prior: any[] = db
    .prepare(
      "SELECT source_job_id,status,missing_checks,content_hash FROM catalogue_jobs WHERE source_id=?",
    )
    .all(source.id);
  const jobs = await collectFeed(
    source,
    fetch,
    new Date().toISOString(),
    35000,
  );
  const plan = planCrawl(prior, jobs);
  const map = new Map(prior.map((j) => [j.source_job_id, j]));
  let unchanged = 0,
    wouldUpdate = 0;
  for (const job of jobs) {
    const old = map.get(job.source_job_id);
    if (old) {
      if (
        old.status === "OPEN" &&
        old.content_hash === (await hash(JSON.stringify(job)))
      )
        unchanged++;
      else wouldUpdate++;
    }
  }
  console.log(
    JSON.stringify({
      dryRun: true,
      sourceId: source.id,
      fetched: jobs.length,
      ...plan,
      unchanged,
      wouldUpdate,
      databaseWrites: 0,
    }),
  );
} finally {
  db.close();
}
