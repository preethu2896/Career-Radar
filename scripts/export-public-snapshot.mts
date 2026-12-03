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
  const incremental =
    db
      .prepare(
        "SELECT value FROM catalogue_meta WHERE key='public_incremental'",
      )
      .get()?.value === "v2";
  const clocks: Record<string, { checked: string; expires: string }> =
    incremental
      ? JSON.parse(
          String(
            db
              .prepare(
                "SELECT clocks FROM public_incremental_runtime WHERE id=1",
              )
              .get()?.clocks ?? "{}",
          ),
        )
      : {};
  const jobs = [];
  for (const r of db
    .prepare(
      "SELECT j.record_json,j.expires_at,d.description FROM public_jobs j JOIN public_job_details d ON d.id=j.id",
    )
    .all() as any[]) {
    const record = JSON.parse(r.record_json),
      clock = clocks[record.source_id];
    if (
      (incremental ? clock?.expires : r.expires_at) <= createdAt ||
      (incremental && !clock)
    )
      continue;
    jobs.push({
      ...record,
      ...(clock ? { last_checked_at: clock.checked } : {}),
      description: await expandDescription(r.description),
    });
  }
  const companies = [];
  for (const r of db
    .prepare("SELECT record_json,eligibility_json FROM public_companies")
    .all() as any[]) {
    const eligibility = JSON.parse(await expandPublicIndex(r.eligibility_json));
    const live = Array.isArray(eligibility)
      ? eligibility.filter((t: number) => t > Date.parse(createdAt)).length
      : Object.entries(eligibility.sources ?? {}).reduce(
          (n, [id, count]) =>
            n + (clocks[id]?.expires > createdAt ? Number(count) : 0),
          0,
        );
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
