import { publicCatalogueView } from "../supabase/functions/_shared/catalogueVisibility.ts";
import { DatabaseSync } from "node:sqlite";
import { writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { expandDescription } from "../supabase/functions/_shared/descriptionCodec.ts";
import { expandPublicIndex } from "../supabase/functions/_shared/publicIndexCodec.ts";
const [database, output] = process.argv.slice(2);
if (!database || !output || /^(https?|libsql):/i.test(database))
  throw Error("LOCAL_SQLITE_AND_OUTPUT_REQUIRED");
const db = new DatabaseSync(database, { readOnly: true }),
  createdAt = new Date().toISOString();
try {
  const ready = db
    .prepare("SELECT value FROM catalogue_meta WHERE key='public_model'")
    .get();
  if (ready?.value !== "eligible-public-v1") throw Error("HOT_MODEL_REQUIRED");
  const jobs = [];
  for (const r of db
    .prepare(
      "SELECT j.record_json,d.description FROM public_jobs j JOIN public_job_details d ON d.id=j.id WHERE j.expires_at>?",
    )
    .all(createdAt) as any[])
    jobs.push({
      ...JSON.parse(r.record_json),
      description: await expandDescription(r.description),
    });
  const companies = [];
  for (const r of db
    .prepare("SELECT record_json,eligibility_json FROM public_companies")
    .all() as any[]) {
    const live = JSON.parse(await expandPublicIndex(r.eligibility_json)).filter(
      (t: number) => t > Date.parse(createdAt),
    ).length;
    if (live)
      companies.push({ ...JSON.parse(r.record_json), liveJobCount: live });
  }
  const snapshot = publicCatalogueView(
    { version: 1, createdAt, jobs, companies },
    { alreadyPublic: true },
  );
  const bytes = gzipSync(JSON.stringify(snapshot));
  if (bytes.length > 10 * 1024 * 1024)
    throw Error("FALLBACK_SNAPSHOT_NEEDS_SHARDING_OVER_10MB");
  await writeFile(output, bytes, { mode: 0o600 });
  console.log(
    JSON.stringify({
      publicSnapshot: true,
      jobs: jobs.length,
      companies: companies.length,
      bytes: bytes.length,
      createdAt,
      contacts: false,
      applyLinks: false,
      productionWrites: 0,
    }),
  );
} finally {
  db.close();
}
