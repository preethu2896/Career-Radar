import { compressPublicIndex, expandPublicIndex } from "./publicIndexCodec.ts";
import {
  HOT_VERSION,
  key,
  tokens,
  type HotManifest,
} from "./publicHotModel.ts";
import { publicCatalogueView } from "./catalogueVisibility.ts";
import { appendJobSearchAliases } from "./catalogueSearch.ts";
import { hash, slug, type CatalogueSource } from "./catalogueWriter.ts";
import { compressDescription } from "./descriptionCodec.ts";
import { explicitlyAcceptsFreshers } from "./jobEligibility.ts";
import { planCrawl } from "./catalogueCrawlPlan.ts";
import type { FeedJob } from "./jobFeeds.ts";
import type { HotWriter } from "./publicHotBuilder.ts";
import { splitBoundedChunks } from "./catalogueWriteTransport.ts";
export const LAUNCH_CAP = 5000;
export const INCREMENTAL_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS public_incremental_state(id INTEGER PRIMARY KEY CHECK(id=1),bundle TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS public_incremental_runtime(id INTEGER PRIMARY KEY CHECK(id=1),clocks TEXT NOT NULL,packed_clocks TEXT NOT NULL DEFAULT '{}',pending_clocks TEXT NOT NULL DEFAULT '{}',pending_purge INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS public_source_checkpoints(id TEXT PRIMARY KEY,payload TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS public_pending_jobs(id TEXT PRIMARY KEY,payload TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS public_change_log(seq INTEGER PRIMARY KEY AUTOINCREMENT,at TEXT NOT NULL,patch TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS public_purge_outbox(id TEXT PRIMARY KEY,attempts INTEGER NOT NULL DEFAULT 0,next_at TEXT NOT NULL,last_error TEXT,alerted INTEGER NOT NULL DEFAULT 0)",
];
type S = { sql: string; args?: any[] };
type Entry = {
  rid: number;
  record: any;
  search: string;
  expires: string;
  hash: string;
};
type Company = { rid: number; record: any };
type Bundle = {
  version: 2;
  generation: string;
  jobHigh: number;
  companyHigh: number;
  jobs: Record<string, Entry>;
  companies: Record<string, Company>;
  sets: Record<string, number[]>;
  manifest: HotManifest;
};
export type PublicDelta = {
  id: string;
  entry: Entry | null;
  description?: string;
  company?: any;
};
export type Clocks = Record<string, { checked: string; expires: string }>;
const encode = async (v: any) => compressPublicIndex(JSON.stringify(v));
const decode = async (v: string) => JSON.parse(await expandPublicIndex(v));
const statements = async (tx: any, ss: S[]) => {
  for (const chunk of splitBoundedChunks(ss)) await tx.batch(chunk);
};
const eq = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
/** Explicit one-time setup. No scheduled code calls this function. */
export async function bootstrapIncrementalModel(
  db: HotWriter,
  now = new Date(),
) {
  const count = Number(
    (await db.execute({ sql: "SELECT count(*) AS n FROM public_jobs" })).rows[0]
      .n,
  );
  if (count > LAUNCH_CAP) throw Error("ELIGIBLE_LAUNCH_CAP_EXCEEDED");
  for (const sql of INCREMENTAL_SCHEMA) await db.execute({ sql });
  if (
    (
      await db.execute({
        sql: "SELECT id FROM public_incremental_state WHERE id=1",
      })
    ).rows.length
  )
    throw Error("ALREADY_BOOTSTRAPPED");
  const jobs: Record<string, Entry> = {},
    companies: Record<string, Company> = {},
    sets: Record<string, number[]> = {},
    clocks: Clocks = {};
  const tx = await db.transaction("write");
  try {
    let after = 0;
    while (true) {
      const r = await tx.execute({
        sql: "SELECT j.rowid AS rid,j.record_json,j.search_text,j.expires_at,d.content_hash FROM public_jobs j JOIN public_job_details d ON d.id=j.id WHERE j.rowid>? ORDER BY j.rowid LIMIT 100",
        args: [after],
      });
      for (const row of r.rows) {
        const record = JSON.parse(row.record_json);
        jobs[record.id] = {
          rid: Number(row.rid),
          record,
          search: row.search_text,
          expires: row.expires_at,
          hash: row.content_hash,
        };
        clocks[record.source_id] = {
          checked: record.last_checked_at,
          expires: row.expires_at,
        };
      }
      if (r.rows.length < 100) break;
      after = Number(r.rows.at(-1).rid);
    }
    after = 0;
    while (true) {
      const r = await tx.execute({
        sql: "SELECT rowid AS rid,record_json FROM public_companies WHERE rowid>? ORDER BY rowid LIMIT 100",
        args: [after],
      });
      for (const row of r.rows) {
        const record = JSON.parse(row.record_json);
        companies[record.id] = { rid: Number(row.rid), record };
      }
      if (r.rows.length < 100) break;
      after = Number(r.rows.at(-1).rid);
    }
    let last = "";
    while (true) {
      const r = await tx.execute({
        sql: "SELECT key,members FROM public_sets WHERE key>? ORDER BY key LIMIT 100",
        args: [last],
      });
      for (const row of r.rows) sets[row.key] = await decode(row.members);
      if (r.rows.length < 100) break;
      last = String(r.rows.at(-1).key);
    }
    const manifest: HotManifest = await decode(
      (
        await tx.execute({
          sql: "SELECT manifest FROM public_catalogue_state WHERE id=1",
        })
      ).rows[0].manifest,
    );
    const high = (
      await tx.execute({
        sql: "SELECT highwater,company_highwater FROM public_rowid_sequence WHERE id=1",
      })
    ).rows[0];
    const bundle: Bundle = {
      version: 2,
      generation: manifest.generation,
      jobHigh: Number(high?.highwater ?? 0),
      companyHigh: Number(high?.company_highwater ?? 0),
      jobs,
      companies,
      sets,
      manifest,
    };
    manifest.sourceGroups = Object.entries(groupSources(jobs));
    for (const [id, c] of Object.entries(companies)) {
      const sources: Record<string, number> = {};
      for (const j of Object.values(jobs))
        if (j.record.company_id === id)
          sources[j.record.source_id] = (sources[j.record.source_id] ?? 0) + 1;
      await tx.execute({
        sql: "UPDATE public_companies SET eligibility_json=? WHERE id=?",
        args: [await encode({ sources }), id],
      });
    }
    await tx.execute({
      sql: "INSERT INTO public_incremental_state(id,bundle)VALUES(1,?)",
      args: [await encode(bundle)],
    });
    await tx.execute({
      sql: "INSERT INTO public_incremental_runtime(id,clocks,packed_clocks,pending_purge)VALUES(1,?,?,0)",
      args: [JSON.stringify(clocks), await encode(clocks)],
    });
    await tx.execute({
      sql: "UPDATE public_catalogue_state SET manifest=? WHERE id=1",
      args: [await encode(manifest)],
    });
    await tx.execute({
      sql: "INSERT INTO catalogue_meta(key,value)VALUES('public_incremental','v2') ON CONFLICT(key)DO UPDATE SET value=excluded.value",
    });
    await tx.commit();
    return { bootstrap: true, jobs: count, scheduled: false };
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}
function groupSources(jobs: Record<string, Entry>) {
  const groups: Record<string, number[]> = {};
  for (const j of Object.values(jobs))
    (groups[j.record.source_id] ??= []).push(j.rid);
  return groups;
}
/** Source registration is explicit admin work, never a scheduled fallback scan. */
export async function registerIncrementalSource(
  db: HotWriter,
  sourceId: string,
) {
  if (
    !(
      await db.execute({
        sql: "SELECT id FROM public_incremental_state WHERE id=1",
      })
    ).rows.length
  )
    throw Error("EXPLICIT_BOOTSTRAP_REQUIRED");
  if (
    (
      await db.execute({
        sql: "SELECT id FROM public_source_checkpoints WHERE id=?",
        args: [sourceId],
      })
    ).rows.length
  )
    return { registered: sourceId, alreadyRegistered: true };
  if (
    Number(
      (
        await db.execute({
          sql: "SELECT count(*) AS n FROM public_source_checkpoints",
        })
      ).rows[0].n,
    ) >= 200
  )
    throw Error("SOURCE_RAMP_CAP_200");
  const r = await db.execute({
    sql: "SELECT id,source_job_id,content_hash,company_id,company_slug,role_slug,first_seen_at,published_at,status,missing_checks FROM catalogue_jobs WHERE source_id=? AND status<>'CLOSED'",
    args: [sourceId],
  });
  if (r.rows.length > LAUNCH_CAP)
    throw Error("SOURCE_REQUIRES_MANUAL_SCOPE_REVIEW");
  const hotIds = new Set(
    (
      await db.execute({
        sql: "SELECT id FROM public_jobs WHERE source_id=?",
        args: [sourceId],
      })
    ).rows.map((r) => r.id),
  );
  for (const row of r.rows) row.public_present = hotIds.has(row.id);
  const statement = {
    sql: "INSERT INTO public_source_checkpoints(id,payload)VALUES(?,?) ON CONFLICT(id)DO NOTHING",
    args: [sourceId, await encode({ jobs: r.rows })],
  };
  const tx = await db.transaction("write");
  try {
    await tx.execute(statement);
    await appendJournal(tx, [statement], new Date().toISOString());
    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }
  return { registered: sourceId, jobs: r.rows.length };
}
function rawJob(
  source: CatalogueSource,
  j: FeedJob,
  old: any,
  digest: string,
  checked: string,
  id: string,
) {
  return {
    id,
    company_id: source.company_id,
    source_id: source.id,
    source_job_id: j.source_job_id,
    company_slug: old?.company_slug ?? slug(source.company_name),
    role_slug:
      old?.role_slug ??
      slug(j.title).slice(0, 140) + "-" + id.replaceAll("-", "").slice(0, 16),
    title: j.title,
    location: j.location,
    work_mode: j.work_mode,
    employment_type: j.employment_type,
    experience_requirement: j.experience_requirement,
    skills: JSON.stringify(j.skills),
    source_url: j.source_url,
    application_url: j.application_url,
    status: "OPEN",
    missing_checks: 0,
    published_at: old?.published_at ?? j.published_at,
    first_seen_at: old?.first_seen_at ?? checked,
    content_hash: digest,
    accepts_freshers: Number(
      explicitlyAcceptsFreshers(j.experience_requirement),
    ),
    internship: Number(
      /\bintern(?:ship)?\b/i.test(j.title + " " + (j.employment_type ?? "")),
    ),
    search_text: appendJobSearchAliases(
      key([j.title, source.company_name, j.location, ...j.skills].join(" ")),
    ),
    location_key: key(j.location),
  };
}
export async function ingestIncrementalSource(
  db: HotWriter,
  source: CatalogueSource,
  jobs: FeedJob[],
  now = new Date(),
  alert?: (message: string) => Promise<void>,
) {
  const checkpoint = (
    await db.execute({
      sql: "SELECT payload FROM public_source_checkpoints WHERE id=?",
      args: [source.id],
    })
  ).rows[0];
  if (!checkpoint) throw Error("SOURCE_REQUIRES_EXPLICIT_REGISTRATION");
  const prior: any[] = (await decode(checkpoint.payload)).jobs;
  const plan = planCrawl(prior, jobs, true),
    known = new Map(prior.map((j) => [j.source_job_id, j])),
    ids = new Set(jobs.map((j) => j.source_job_id));
  const co = (
    await db.execute({
      sql: "SELECT * FROM catalogue_companies WHERE id=?",
      args: [source.company_id],
    })
  ).rows[0];
  if (!co) throw Error("COMPANY_MISSING");
  const c = JSON.parse(co.record_json);
  const company = publicCatalogueView({
    id: co.id,
    identityKey: c.identityKey ?? co.id,
    name: co.name,
    profilePath: co.profile_path,
    city: co.city,
    country: co.country,
    industry: co.industry,
    website: c.website,
    logoUrl: c.logoUrl,
    description: c.description ?? null,
    headquarters:
      c.headquarters ?? [co.city, co.country].filter(Boolean).join(", "),
    addedAt: c.addedAt ?? co.added_at,
    hasCareerPortal: !!(c.hasCareerPortal || c.careerUrls?.length),
    careerUrls: [],
    verificationStatuses: c.verificationStatuses ?? [],
    cityAssociations: [],
    sourceRows: [],
    roles: [],
    openingCounts: [],
    identityReviewStatuses: [],
  });
  const runtime = (
    await db.execute({
      sql: "SELECT clocks,pending_clocks,pending_purge FROM public_incremental_runtime WHERE id=1",
    })
  ).rows[0];
  if (!runtime) throw Error("EXPLICIT_BOOTSTRAP_REQUIRED");
  // Checkpoints retain active jobs only. Reappearing IDs use indexed lookups,
  // so historical closures never make unchanged feed comparisons expensive.
  const historical = new Map<string, any>(),
    unknown = jobs.filter((j) => !known.has(j.source_job_id));
  for (let i = 0; i < unknown.length; i += 100) {
    const batch = unknown.slice(i, i + 100);
    const r = await db.execute({
      sql: `SELECT id,source_job_id,content_hash,company_id,company_slug,role_slug,first_seen_at,published_at,status,missing_checks FROM catalogue_jobs WHERE source_id=? AND source_job_id IN (${batch.map(() => "?").join(",")})`,
      args: [source.id, ...batch.map((j) => j.source_job_id)],
    });
    for (const row of r.rows) historical.set(row.source_job_id, row);
  }
  const checked = now.toISOString(),
    expires = new Date(+now + 72 * 3600000).toISOString(),
    clocks: Clocks = JSON.parse(runtime.clocks),
    stagedClocks: Clocks = JSON.parse(runtime.pending_clocks ?? "{}"),
    pending: S[] = [],
    raw: S[] = [],
    next = new Map(known),
    changed: PublicDelta[] = [];
  for (const j of jobs) {
    const old = known.get(j.source_job_id) ?? historical.get(j.source_job_id),
      digest = await hash(JSON.stringify(j));
    const rawUnchanged = old?.content_hash === digest && old.status === "OPEN";
    const requiresPromotion =
      !old?.public_present ||
      !clocks[source.id] ||
      clocks[source.id]!.expires <= checked;
    if (rawUnchanged && !requiresPromotion) {
      if (old.missing_checks) {
        raw.push({
          sql: "UPDATE catalogue_jobs SET missing_checks=0 WHERE id=?",
          args: [old.id],
        });
        next.set(j.source_job_id, { ...old, missing_checks: 0 });
      }
      continue;
    }
    const h = await hash(source.id + ":" + j.source_job_id),
      id =
        old?.id ??
        [
          h.slice(0, 8),
          h.slice(8, 12),
          "5" + h.slice(13, 16),
          "a" + h.slice(17, 20),
          h.slice(20, 32),
        ].join("-"),
      record = rawJob(source, j, old, digest, checked, id),
      description = await compressDescription(j.description),
      r = { ...record, description };
    const cols = Object.keys(r);
    if (!rawUnchanged)
      raw.push({
        sql: `INSERT INTO catalogue_jobs(${cols.join(",")})VALUES(${cols.map(() => "?").join(",")}) ON CONFLICT(id)DO UPDATE SET ${cols
          .filter(
            (k) =>
              ![
                "id",
                "source_id",
                "source_job_id",
                "company_slug",
                "role_slug",
                "first_seen_at",
              ].includes(k),
          )
          .map((k) => k + "=excluded." + k)
          .join(",")}`,
        args: cols.map((k) => (r as any)[k]),
      });
    next.set(j.source_job_id, { ...record, public_present: true });
    const publicRecord = publicCatalogueView(
      {
        ...record,
        skills: j.skills,
        company_name: source.company_name,
        company_profile_path: company.profilePath,
        company_logo_url: company.logoUrl ?? null,
        last_checked_at: checked,
        source_enabled: 1,
        has_verified_source: true,
        source_kind: "OFFICIAL",
        publication_state: "PUBLISHED",
        feed_board_id: source.id,
        source_url: null,
        application_url: null,
      },
      { alreadyPublic: true },
    );
    delete publicRecord.source_job_id;
    delete publicRecord.content_hash;
    delete publicRecord.search_text;
    delete publicRecord.location_key;
    changed.push({
      id,
      entry: {
        rid: 0,
        record: publicRecord,
        search: record.search_text,
        expires,
        hash: digest,
      },
      description,
      company,
    });
  }
  for (const old of prior.filter(
    (j) => j.status !== "CLOSED" && !ids.has(j.source_job_id),
  )) {
    const miss = Number(old.missing_checks ?? 0) + 1,
      status = miss >= 2 ? "CLOSED" : "OPEN";
    raw.push({
      sql: "UPDATE catalogue_jobs SET missing_checks=?,status=? WHERE id=?",
      args: [miss, status, old.id],
    });
    if (status === "CLOSED") next.delete(old.source_job_id);
    else next.set(old.source_job_id, { ...old, missing_checks: miss, status });
    if (status === "CLOSED") changed.push({ id: old.id, entry: null });
  }
  // Check the resulting public set before ANY raw job writes, including other pending sources.
  if (changed.length) {
    const state = await loadBundle(db),
      queued = (
        await db.execute({ sql: "SELECT payload FROM public_pending_jobs" })
      ).rows.map((r) => JSON.parse(r.payload));
    const projected = new Set(
      Object.values(state.jobs)
        .filter(
          (j) =>
            Date.parse(clocks[j.record.source_id]?.expires ?? j.expires) > +now,
        )
        .map((j) => j.record.id),
    );
    for (const d of [...queued, ...changed])
      d.entry ? projected.add(d.id) : projected.delete(d.id);
    if (projected.size > LAUNCH_CAP) {
      if (alert)
        await alert(
          `CareerRadar launch cap reached: ${projected.size} eligible jobs exceeds ${LAUNCH_CAP}. Source ${source.id} was not applied.`,
        );
      throw Error("ELIGIBLE_LAUNCH_CAP_EXCEEDED");
    }
  }
  for (const delta of changed)
    pending.push({
      sql: "INSERT INTO public_pending_jobs(id,payload)VALUES(?,?) ON CONFLICT(id)DO UPDATE SET payload=excluded.payload",
      args: [delta.id, JSON.stringify(delta)],
    });
  const tx = await db.transaction("write");
  try {
    if (source.lease_owner) {
      const guard = await tx.execute({
        sql: "SELECT id FROM catalogue_sources WHERE id=? AND lease_owner=? AND lease_expires_at>?",
        args: [source.id, source.lease_owner, new Date().toISOString()],
      });
      if (!guard.rows.length) throw Error("SOURCE_LEASE_EXPIRED");
    }
    if (changed.length) {
      const locked = await loadBundle(tx),
        other = (
          await tx.execute({ sql: "SELECT payload FROM public_pending_jobs" })
        ).rows;
      const projected = new Set(
        Object.values(locked.jobs)
          .filter(
            (j) =>
              Date.parse(clocks[j.record.source_id]?.expires ?? j.expires) >
              +now,
          )
          .map((j) => j.record.id),
      );
      for (const d of [
        ...other.map((r: any) => JSON.parse(r.payload)),
        ...changed,
      ])
        d.entry ? projected.add(d.id) : projected.delete(d.id);
      if (projected.size > LAUNCH_CAP)
        throw Error("ELIGIBLE_LAUNCH_CAP_EXCEEDED");
    }
    await statements(tx, [...raw, ...pending]);
    if (raw.length || changed.length)
      await tx.execute({
        sql: "UPDATE public_source_checkpoints SET payload=? WHERE id=?",
        args: [await encode({ jobs: [...next.values()] }), source.id],
      });
    const heartbeatChanged =
      (stagedClocks[source.id] ?? clocks[source.id])?.checked !== checked;
    stagedClocks[source.id] = { checked, expires };
    if (heartbeatChanged) {
      await tx.execute({
        sql: "UPDATE public_incremental_runtime SET pending_clocks=?,pending_purge=1 WHERE id=1",
        args: [JSON.stringify(stagedClocks)],
      });
      await tx.execute({
        sql: "UPDATE catalogue_sources SET last_success_at=?,next_due_at=?,last_error=NULL,snapshot_count=?,lease_owner=NULL,lease_expires_at=NULL WHERE id=?",
        args: [
          checked,
          new Date(+now + 12 * 3600000).toISOString(),
          jobs.length,
          source.id,
        ],
      });
    }
    if (raw.length || changed.length || heartbeatChanged)
      await tx.execute({
        sql: "INSERT INTO public_change_log(at,patch)VALUES(?,?)",
        args: [
          checked,
          JSON.stringify([
            {
              sql: "UPDATE public_source_checkpoints SET payload=? WHERE id=?",
              args: [await encode({ jobs: [...next.values()] }), source.id],
            },
            {
              sql: "UPDATE public_incremental_runtime SET pending_clocks=?,pending_purge=1 WHERE id=1",
              args: [JSON.stringify(stagedClocks)],
            },
          ]),
        ],
      });
    await tx.commit();
    return {
      ...plan,
      changed: changed.length,
      jobWrites: raw.length,
      heartbeatWrites: heartbeatChanged ? 2 : 0,
      unchanged: jobs.length - changed.filter((d) => d.entry).length,
    };
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}
async function loadBundle(db: any): Promise<Bundle> {
  const r = (
    await db.execute({
      sql: "SELECT bundle FROM public_incremental_state WHERE id=1",
    })
  ).rows[0];
  if (!r) throw Error("EXPLICIT_BOOTSTRAP_REQUIRED");
  return decode(r.bundle);
}
/** Test/admin delta queue; production ingestion constructs these only after a complete plausible feed. */
export async function queuePublicDelta(db: any, delta: PublicDelta) {
  await db.execute({
    sql: "INSERT INTO public_pending_jobs(id,payload)VALUES(?,?) ON CONFLICT(id)DO UPDATE SET payload=excluded.payload",
    args: [delta.id, JSON.stringify(delta)],
  });
}
function derive(b: Bundle, clocks: Clocks, now: Date) {
  const sets: Record<string, number[]> = {},
    all = Object.values(b.jobs),
    group = new Map<string, Entry[]>();
  const add = (k: string, id: number) => {
    (sets[k] ??= []).push(id);
  };
  const prefix = (kind: string, text: string, id: number) => {
    for (const term of new Set(tokens(text)))
      for (let n = 2; n <= Math.min(64, term.length); n++)
        add(kind + ":" + term.slice(0, n), id);
  };
  const expiry = new Map<number, number[]>(),
    posted = new Map<number, number[]>();
  for (const j of all) {
    const r = j.record;
    prefix("job", j.search, j.rid);
    prefix("location", r.location ?? "", j.rid);
    prefix("employer", r.company_name, j.rid);
    add("employerId:" + r.company_id, j.rid);
    add("work:" + key(r.work_mode ?? ""), j.rid);
    if (r.accepts_freshers === 1) add("experience:freshers", j.rid);
    if (r.internship === 1) add("experience:internship", j.rid);
    if (tokens(r.location ?? "").includes("india"))
      add("locationCountry:india", j.rid);
    const until = Date.parse(clocks[r.source_id]?.expires ?? j.expires);
    (expiry.get(until) ?? (expiry.set(until, []), expiry.get(until)!)).push(
      j.rid,
    );
    const at = Date.parse(r.published_at);
    if (Number.isFinite(at))
      (posted.get(at) ?? (posted.set(at, []), posted.get(at)!)).push(j.rid);
    const g = group.get(r.company_id) ?? [];
    g.push(j);
    group.set(r.company_id, g);
  }
  sets["locationCountry:india"] ??= [];
  const companies: HotManifest["companies"] = [];
  const companyRows: Record<string, any> = {};
  for (const [id, jobs] of group) {
    const c = b.companies[id];
    if (!c) throw Error("HOT_COMPANY_MISSING");
    const r = c.record;
    const sources: Record<string, number> = {};
    for (const j of jobs)
      sources[j.record.source_id] = (sources[j.record.source_id] ?? 0) + 1;
    companyRows[id] = {
      record: { ...r, liveJobCount: jobs.length },
      eligibility: { sources },
    };
    companies.push({
      rid: c.rid,
      id,
      name: r.name,
      location: jobs[0]!.record.location ?? null,
      logoUrl: r.logoUrl ?? null,
      city: r.city ?? null,
      country: r.country ?? null,
      industry: r.industry ?? null,
      addedAt: r.addedAt ?? null,
      jobs: jobs.map((j) => j.rid),
    });
    prefix(
      "company",
      key([r.name, r.industry].filter(Boolean).join(" ")),
      c.rid,
    );
    prefix("city", [r.city, r.country].filter(Boolean).join(" "), c.rid);
    if (r.industry) add("industry:" + key(r.industry), c.rid);
    if (r.addedAt) add("companyAdded", c.rid);
  }
  for (const k in sets) sets[k] = [...new Set(sets[k])].sort((a, b) => a - b);
  const order: Record<string, number[]> = {};
  for (const sort of ["checked", "posted", "company"])
    order[sort] = [...all]
      .sort((a, b) => {
        const x = a.record,
          y = b.record;
        return (
          (sort === "checked"
            ? String(
                clocks[y.source_id]?.checked ?? y.last_checked_at,
              ).localeCompare(
                String(clocks[x.source_id]?.checked ?? x.last_checked_at),
              )
            : sort === "posted"
              ? String(y.published_at ?? "").localeCompare(
                  String(x.published_at ?? ""),
                )
              : key(x.company_name).localeCompare(key(y.company_name)) ||
                x.title.localeCompare(y.title)) || x.id.localeCompare(y.id)
        );
      })
      .map((j) => j.rid);
  const manifest: HotManifest = {
    version: HOT_VERSION,
    generation: b.generation,
    builtAt: now.toISOString(),
    cursorSecret: b.manifest.cursorSecret,
    order,
    expiry: [...expiry],
    posted: [...posted],
    sourceGroups: Object.entries(groupSources(b.jobs)),
    companies,
    companyOrder: {
      name: [...companies]
        .sort(
          (a, b) =>
            key(a.name).localeCompare(key(b.name)) || a.id.localeCompare(b.id),
        )
        .map((c) => c.rid),
      recent: [...companies]
        .sort(
          (a, b) =>
            String(b.addedAt ?? "").localeCompare(String(a.addedAt ?? "")) ||
            key(a.name).localeCompare(key(b.name)) ||
            a.id.localeCompare(b.id),
        )
        .map((c) => c.rid),
    },
  };
  return { sets, manifest, companyRows };
}
export async function finalizeIncremental(
  db: HotWriter,
  options: { now?: Date; alert?: (s: string) => Promise<void> } = {},
) {
  const now = options.now ?? new Date(),
    runtime = (
      await db.execute({
        sql: "SELECT clocks,pending_clocks,pending_purge FROM public_incremental_runtime WHERE id=1",
      })
    ).rows[0];
  if (!runtime) throw Error("EXPLICIT_BOOTSTRAP_REQUIRED");
  const oldClocks: Clocks = JSON.parse(runtime.clocks),
    pendingClocks: Clocks = JSON.parse(runtime.pending_clocks ?? "{}");
  const clocks: Clocks = { ...oldClocks, ...pendingClocks },
    pending = (
      await db.execute({
        sql: "SELECT id,payload FROM public_pending_jobs LIMIT 5001",
      })
    ).rows;
  if (pending.length > LAUNCH_CAP) throw Error("PENDING_LAUNCH_CAP_EXCEEDED");
  // Expiry is indexed in RAM; no historical or public job-table scans in this path.
  const expired = Object.values(oldClocks).some(
    (c) => Date.parse(c.expires) <= +now,
  );
  if (!pending.length && !expired) {
    if (!runtime.pending_purge)
      return { changed: 0, writes: 0, bootstrap: false };
    const tx = await db.transaction("write");
    try {
      await tx.execute({
        sql: "INSERT INTO public_change_log(at,patch)VALUES(?,?)",
        args: [
          now.toISOString(),
          JSON.stringify([
            {
              sql: "UPDATE public_incremental_runtime SET clocks=?,packed_clocks=?,pending_clocks='{}',pending_purge=0 WHERE id=1",
              args: [JSON.stringify(clocks), await encode(clocks)],
            },
          ]),
        ],
      });
      await tx.execute({
        sql: "UPDATE public_incremental_runtime SET clocks=?,packed_clocks=?,pending_clocks='{}',pending_purge=0 WHERE id=1",
        args: [JSON.stringify(clocks), await encode(clocks)],
      });
      await tx.execute({
        sql: "INSERT INTO public_purge_outbox(id,next_at)VALUES(?,?)",
        args: [crypto.randomUUID(), now.toISOString()],
      });
      await tx.commit();
      return { changed: 0, heartbeatOnly: true, bootstrap: false };
    } catch (e) {
      await tx.rollback();
      throw e;
    }
  }
  const b = await loadBundle(db),
    before = JSON.parse(JSON.stringify(b)) as Bundle,
    deltas: PublicDelta[] = pending.map((p) => JSON.parse(p.payload));
  for (const j of Object.values(b.jobs))
    if (
      Date.parse(oldClocks[j.record.source_id]?.expires ?? j.expires) <= +now &&
      !deltas.some((d) => d.id === j.record.id)
    )
      deltas.push({ id: j.record.id, entry: null });
  for (const d of deltas) {
    if (!d.entry) {
      delete b.jobs[d.id];
      continue;
    }
    d.entry.rid = b.jobs[d.id]?.rid ?? ++b.jobHigh;
    b.jobs[d.id] = d.entry;
    if (d.company) {
      const id = d.entry.record.company_id;
      b.companies[id] = {
        rid: b.companies[id]?.rid ?? ++b.companyHigh,
        record: d.company,
      };
    }
  }
  if (Object.keys(b.jobs).length > LAUNCH_CAP) {
    if (options.alert)
      await options.alert(
        "CareerRadar eligible launch cap exceeded; finalization was rolled back.",
      );
    throw Error("ELIGIBLE_LAUNCH_CAP_EXCEEDED");
  }
  if (!deltas.length && !runtime.pending_purge)
    return { changed: 0, writes: 0, bootstrap: false };
  b.generation = crypto.randomUUID();
  const derived = derive(b, clocks, now),
    ss: S[] = [];
  for (const d of deltas) {
    if (!d.entry) {
      ss.push(
        { sql: "DELETE FROM public_job_details WHERE id=?", args: [d.id] },
        { sql: "DELETE FROM public_jobs WHERE id=?", args: [d.id] },
      );
      continue;
    }
    const e = b.jobs[d.id]!,
      r = e.record;
    ss.push({
      sql: "INSERT INTO public_jobs(rowid,id,company_id,source_id,company_slug,role_slug,title,company,location,workMode,experience,postedAt,expires_at,search_text,record_json,model_generation)VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id)DO UPDATE SET company_id=excluded.company_id,title=excluded.title,company=excluded.company,location=excluded.location,workMode=excluded.workMode,experience=excluded.experience,postedAt=excluded.postedAt,expires_at=excluded.expires_at,search_text=excluded.search_text,record_json=excluded.record_json,model_generation=excluded.model_generation",
      args: [
        e.rid,
        d.id,
        r.company_id,
        r.source_id,
        r.company_slug,
        r.role_slug,
        r.title,
        r.company_name,
        r.location,
        r.work_mode,
        r.experience_requirement,
        r.published_at,
        e.expires,
        e.search,
        JSON.stringify(r),
        b.generation,
      ],
    });
    if (d.description !== undefined)
      ss.push({
        sql: "INSERT INTO public_job_details(rowid,id,description,content_hash)VALUES(?,?,?,?) ON CONFLICT(id)DO UPDATE SET description=excluded.description,content_hash=excluded.content_hash",
        args: [e.rid, d.id, d.description, e.hash],
      });
  }
  for (const [id, c] of Object.entries(b.companies)) {
    const row = derived.companyRows[id];
    if (!row) {
      ss.push({ sql: "DELETE FROM public_companies WHERE id=?", args: [id] });
      delete b.companies[id];
      continue;
    }
    const oldGroup =
        before.manifest.companies.find((x) => x.id === id)?.jobs ?? [],
      newGroup =
        derived.manifest.companies.find((x) => x.id === id)?.jobs ?? [];
    if (!eq(before.companies[id]?.record, c.record) || !eq(oldGroup, newGroup))
      ss.push({
        sql: "INSERT INTO public_companies(rowid,id,profile_path,name,search_text,record_json,eligibility_json,model_generation)VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id)DO UPDATE SET profile_path=excluded.profile_path,name=excluded.name,search_text=excluded.search_text,record_json=excluded.record_json,eligibility_json=excluded.eligibility_json,model_generation=excluded.model_generation",
        args: [
          c.rid,
          id,
          c.record.profilePath,
          c.record.name,
          key([c.record.name, c.record.industry].filter(Boolean).join(" ")),
          JSON.stringify(row.record),
          await encode(row.eligibility),
          b.generation,
        ],
      });
  }
  let changedSets = 0;
  for (const k of new Set([
    ...Object.keys(before.sets),
    ...Object.keys(derived.sets),
  ]))
    if (!eq(before.sets[k], derived.sets[k])) {
      changedSets++;
      if (!derived.sets[k])
        ss.push({ sql: "DELETE FROM public_sets WHERE key=?", args: [k] });
      else
        ss.push({
          sql: "INSERT INTO public_sets(key,members,n)VALUES(?,?,?) ON CONFLICT(key)DO UPDATE SET members=excluded.members,n=excluded.n",
          args: [k, await encode(derived.sets[k]), derived.sets[k].length],
        });
    }
  b.sets = derived.sets;
  b.manifest = derived.manifest;
  ss.push(
    {
      sql: "UPDATE public_catalogue_state SET manifest=? WHERE id=1",
      args: [await encode(b.manifest)],
    },
    {
      sql: "UPDATE catalogue_meta SET value=? WHERE key='public_generation'",
      args: [b.generation],
    },
    {
      sql: "UPDATE public_rowid_sequence SET highwater=?,company_highwater=? WHERE id=1",
      args: [b.jobHigh, b.companyHigh],
    },
    {
      sql: "UPDATE public_incremental_runtime SET clocks=?,packed_clocks=?,pending_clocks='{}',pending_purge=0 WHERE id=1",
      args: [JSON.stringify(clocks), await encode(clocks)],
    },
    {
      sql: "UPDATE public_incremental_state SET bundle=? WHERE id=1",
      args: [await encode(b)],
    },
  );
  const tx = await db.transaction("write");
  try {
    await statements(tx, ss);
    await appendJournal(tx, ss, now.toISOString());
    for (const p of pending)
      await tx.execute({
        sql: "DELETE FROM public_pending_jobs WHERE id=?",
        args: [p.id],
      });
    await tx.execute({
      sql: "INSERT INTO public_purge_outbox(id,next_at)VALUES(?,?)",
      args: [b.generation, now.toISOString()],
    });
    await tx.commit();
    return {
      changed: deltas.length,
      changedSets,
      eligibleJobs: Object.keys(b.jobs).length,
      bootstrap: false,
    };
  } catch (e) {
    await tx.rollback();
    throw e;
  }
}
/** Durable retries: a failed purge is never forgotten after transaction commit. */
export async function drainPurgeOutbox(
  db: HotWriter,
  purge: () => Promise<void>,
  alert: (message: string) => Promise<void>,
  now = new Date(),
) {
  const rows = (
    await db.execute({
      sql: "SELECT id,attempts,alerted FROM public_purge_outbox WHERE next_at<=? ORDER BY next_at LIMIT 10",
      args: [now.toISOString()],
    })
  ).rows;
  let sent = 0,
    failed = 0;
  for (const row of rows) {
    try {
      await purge();
      await db.execute({
        sql: "DELETE FROM public_purge_outbox WHERE id=?",
        args: [row.id],
      });
      sent++;
    } catch {
      failed++;
      const attempts = Number(row.attempts) + 1;
      let alerted = Number(row.alerted);
      if (!alerted) {
        try {
          await alert(
            "CareerRadar cache purge failed; retry is queued. Attempts: " +
              attempts,
          );
          alerted = 1;
        } catch {}
      }
      await db.execute({
        sql: "UPDATE public_purge_outbox SET attempts=?,next_at=?,last_error=?,alerted=? WHERE id=?",
        args: [
          attempts,
          new Date(
            +now + Math.min(3600000, 1000 * 2 ** Math.min(12, attempts)),
          ).toISOString(),
          "PURGE_FAILED",
          alerted,
          row.id,
        ],
      });
    }
  }
  return { sent, failed, pending: failed };
}

async function appendJournal(tx: any, ss: S[], at: string) {
  let group: S[] = [],
    size = 0;
  const flush = async () => {
    if (!group.length) return;
    await tx.execute({
      sql: "INSERT INTO public_change_log(at,patch)VALUES(?,?)",
      args: [at, await encode(group)],
    });
    group = [];
    size = 0;
  };
  for (const s of ss) {
    const n = new TextEncoder().encode(JSON.stringify(s)).length;
    if (size + n > 131072) await flush();
    group.push(s);
    size += n;
  }
  await flush();
}

export async function claimIncrementalSources(
  db: any,
  now: Date,
  lease: string,
  after = "",
  dryRun = false,
) {
  if (after.length > 100) throw Error("INVALID_SOURCE_CURSOR");
  const predicate =
    "SELECT s.id FROM public_source_checkpoints p CROSS JOIN catalogue_sources s ON s.id=p.id WHERE p.id>? AND s.enabled=1 AND s.next_due_at<=? AND (s.lease_expires_at IS NULL OR s.lease_expires_at<=?) ORDER BY p.id LIMIT 2";
  const args = [after, now.toISOString(), now.toISOString()];
  return db.execute(
    dryRun
      ? {
          sql:
            "SELECT * FROM catalogue_sources WHERE id IN (" + predicate + ")",
          args,
        }
      : {
          sql:
            "UPDATE catalogue_sources SET lease_owner=?,lease_expires_at=? WHERE id IN (" +
            predicate +
            ") RETURNING *",
          args: [lease, new Date(+now + 150000).toISOString(), ...args],
        },
  );
}
