import { compressPublicIndex } from "./publicIndexCodec.ts";
import {
  HOT_VERSION,
  key,
  tokens,
  type HotManifest,
} from "./publicHotModel.ts";
import { publicCatalogueView } from "./catalogueVisibility.ts";
import { appendJobSearchAliases } from "./catalogueSearch.ts";
import {
  HOT_TABLE_STATEMENTS,
  HOT_TRIGGER_STATEMENTS,
} from "./publicHotSchema.ts";
type Statement = { sql: string; args?: any[] };
export type HotWriter = {
  execute: (s: Statement) => Promise<{ rows: any[] }>;
  batch: (ss: Statement[]) => Promise<any>;
  transaction: (mode: string) => Promise<any>;
};
const parse = (s: any, fallback: any = null) => {
  try {
    return JSON.parse(s);
  } catch {
    return fallback;
  }
};
export async function publicMembershipHash(
  hot: any[],
  companyRecords: Map<string, any>,
) {
  const activeCompanyIds = [
    ...new Set(hot.map((j) => String(j.company_id))),
  ].sort();
  const material = JSON.stringify([
    hot.map((j) => [
      j.rid,
      j.id,
      j.company_id,
      j.company_name,
      j.title,
      j.location,
      j.work_mode,
      j.accepts_freshers,
      j.internship,
      j.skills,
    ]),
    activeCompanyIds.map((id) => {
      const c = companyRecords.get(id);
      return [id, c?.name, c?.city, c?.country, c?.industry, c?.addedAt];
    }),
  ]);
  return [
    ...new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material)),
    ),
  ]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
/** One eligible-job input pass. Historical jobs are never changed. For a source
 * refresh the historical input is scoped to that source; summaries scan hot rows.
 * Complete replacement, FTS, sets and publication generation commit atomically. */
export async function rebuildPublicCatalogue(
  db: HotWriter,
  options: {
    scheduled?: boolean;
    publicationOrigin?: "production" | "local";
    maxInputRows?: number;
    now?: Date;
    onProgress?: (event: any) => void;
    sourceId?: string;
    localScenarioSize?: number;
    localScenarioAuthorized?: boolean;
    purge?: (generation: string) => Promise<void>;
  } = {},
) {
  if (options.scheduled) throw Error("BOOTSTRAP_FORBIDDEN_IN_SCHEDULED_PATH");
  const now = options.now ?? new Date(),
    start = Date.now(),
    fresh = new Date(+now - 72 * 3600000).toISOString();
  if (options.localScenarioSize && !options.localScenarioAuthorized)
    throw Error("LOCAL_SCENARIO_ONLY");
  for (const sql of HOT_TABLE_STATEMENTS) await db.execute({ sql });
  for (const [table, columns] of Object.entries({
    public_jobs: { model_generation: "TEXT NOT NULL DEFAULT ''" },
    public_job_details: { content_hash: "TEXT NOT NULL DEFAULT ''" },
    public_companies: {
      eligibility_json: "TEXT NOT NULL DEFAULT '[]'",
      model_generation: "TEXT NOT NULL DEFAULT ''",
    },
    public_rowid_sequence: { company_highwater: "INTEGER NOT NULL DEFAULT 0" },
  })) {
    const r = await db.execute({ sql: `PRAGMA table_info(${table})` });
    for (const [name, definition] of Object.entries(columns))
      if (!r.rows.some((c: any) => c.name === name))
        await db.execute({
          sql: `ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`,
        });
  }
  for (const sql of HOT_TRIGGER_STATEMENTS) await db.execute({ sql });
  const tx = await db.transaction("write");
  let inputRows = 0;
  try {
    const base =
      "SELECT j.rowid AS row_id,j.id,j.company_id,j.source_id,j.company_slug,j.role_slug,j.title,j.location,j.work_mode,j.employment_type,j.experience_requirement,j.skills,j.published_at,j.first_seen_at,j.accepts_freshers,j.internship,j.content_hash,c.name AS company_name,c.profile_path,json_object('identityKey',json_extract(c.record_json,'$.identityKey'),'website',c.website,'logoUrl',json_extract(c.record_json,'$.logoUrl'),'description',json_extract(c.record_json,'$.description'),'headquarters',json_extract(c.record_json,'$.headquarters'),'addedAt',json_extract(c.record_json,'$.addedAt'),'hasCareerPortal',CASE WHEN json_extract(c.record_json,'$.hasCareerPortal') OR json_array_length(json_extract(c.record_json,'$.careerUrls'))>0 THEN 1 ELSE 0 END) AS company_json,c.country AS company_country,c.city AS company_city,c.industry AS company_industry,s.last_success_at FROM ";
    const input: { rows: any[] } = { rows: [] };
    if (options.localScenarioSize) {
      let after = 0;
      while (input.rows.length < options.localScenarioSize) {
        const n = Math.min(200, options.localScenarioSize - input.rows.length);
        const r = await tx.execute({
          sql:
            base +
            "catalogue_jobs j JOIN catalogue_companies c ON c.id=j.company_id JOIN catalogue_sources s ON s.id=j.source_id WHERE j.rowid>? AND j.status='OPEN' ORDER BY j.rowid LIMIT ?",
          args: [after, n],
        });
        if (!r.rows.length) break;
        input.rows.push(...r.rows);
        after = Number(r.rows.at(-1).row_id);
      }
    } else {
      const sources = await tx.execute({
        sql:
          "SELECT id,last_success_at FROM catalogue_sources WHERE enabled=1 AND last_success_at>=? AND last_success_at<=?" +
          (options.sourceId ? " AND id=?" : ""),
        args: options.sourceId
          ? [fresh, now.toISOString(), options.sourceId]
          : [fresh, now.toISOString()],
      });
      for (const source of sources.rows) {
        let after = "";
        while (true) {
          const r = await tx.execute({
            sql:
              base.replace(
                "s.last_success_at FROM ",
                "? AS last_success_at FROM ",
              ) +
              "catalogue_jobs j INDEXED BY catalogue_job_source_order JOIN catalogue_companies c ON c.id=j.company_id WHERE j.source_id=? AND j.status='OPEN' AND j.id>? ORDER BY j.id LIMIT 200",
            args: [source.last_success_at, source.id, after],
          });
          if (!r.rows.length) break;
          input.rows.push(...r.rows);
          after = String(r.rows.at(-1).id);
          if (r.rows.length < 200) break;
        }
      }
    }
    inputRows = input.rows.length;
    if (options.maxInputRows && inputRows > options.maxInputRows)
      throw Error("INPUT_ROW_LIMIT_EXCEEDED");
    options.onProgress?.({ stage: "input-read", rows: inputRows });
    const generation = crypto.randomUUID();
    const priorJobs = new Map<string, number>(),
      priorDetails = new Map<string, string>();
    const collect = async (
      table: string,
      cols: string,
      visit: (r: any) => void,
    ) => {
      let after = 0;
      while (true) {
        const r = await tx.execute({
          sql: `SELECT rowid AS rid,${cols} FROM ${table} WHERE rowid>? ORDER BY rowid LIMIT 500`,
          args: [after],
        });
        for (const row of r.rows) visit(row);
        if (r.rows.length < 500) break;
        after = Number(r.rows.at(-1).rid);
      }
    };
    await collect("public_jobs", "id", (r) =>
      priorJobs.set(r.id, Number(r.rid)),
    );
    await collect("public_job_details", "id,content_hash", (r) =>
      priorDetails.set(r.id, r.content_hash),
    );
    const previousHigh = (
      await tx.execute({
        sql: "SELECT highwater,company_highwater FROM public_rowid_sequence WHERE id=1",
      })
    ).rows[0];
    let rid = Math.max(
      Number(previousHigh?.highwater ?? 0),
      0,
      ...priorJobs.values(),
    );
    const companyRecords = new Map<string, any>(),
      priorCompanyRid = new Map<string, number>();
    await collect("public_companies", "id,record_json", (r) => {
      companyRecords.set(r.id, parse(r.record_json, {}));
      priorCompanyRid.set(r.id, Number(r.rid));
    });
    const details = new Map<string, string>();
    let detailRowsRead = 0;
    const needs = input.rows.filter(
      (j) => priorDetails.get(j.id) !== j.content_hash,
    );
    for (let i = 0; i < needs.length; i += 100) {
      const batch = needs.slice(i, i + 100);
      const r = await tx.execute({
        sql: `SELECT id,description FROM catalogue_jobs WHERE id IN (${batch.map(() => "?").join(",")})`,
        args: batch.map((j) => j.id),
      });
      for (const row of r.rows) details.set(row.id, String(row.description));
      detailRowsRead += r.rows.length;
    }
    let ss: Statement[] = [];
    const flush = async () => {
      if (ss.length) {
        await tx.batch(ss);
        ss = [];
      }
    };
    for (const j of input.rows) {
      const checked = options.localScenarioSize
          ? now.toISOString()
          : String(j.last_success_at),
        expires = new Date(Date.parse(checked) + 72 * 3600000).toISOString();
      if (expires <= now.toISOString()) continue;
      const c = parse(j.company_json, {});
      const company = publicCatalogueView({
        id: j.company_id,
        identityKey: c.identityKey ?? j.company_id,
        name: j.company_name,
        profilePath: j.profile_path,
        website: c.website,
        logoUrl: c.logoUrl,
        description: c.description ?? null,
        country: j.company_country,
        city: j.company_city,
        industry: j.company_industry,
        headquarters:
          c.headquarters ??
          [j.company_city, j.company_country].filter(Boolean).join(", "),
        addedAt: c.addedAt ?? null,
        hasCareerPortal: !!(c.hasCareerPortal || c.careerUrls?.length),
        careerUrls: [],
        verificationStatuses: c.verificationStatuses ?? [],
        cityAssociations: [],
        sourceRows: [],
        roles: [],
        openingCounts: [],
        identityReviewStatuses: [],
      });
      companyRecords.set(String(j.company_id), company);
      const record = publicCatalogueView(
        {
          id: j.id,
          company_id: j.company_id,
          source_id: j.source_id,
          company_slug: j.company_slug,
          role_slug: j.role_slug,
          title: j.title,
          company_name: j.company_name,
          company_profile_path: j.profile_path,
          company_logo_url: company.logoUrl ?? null,
          location: j.location,
          work_mode: j.work_mode,
          employment_type: j.employment_type,
          experience_requirement: j.experience_requirement,
          skills: parse(j.skills, []),
          published_at: j.published_at,
          first_seen_at: j.first_seen_at,
          last_checked_at: checked,
          source_enabled: 1,
          status: "OPEN",
          source_kind: "OFFICIAL",
          publication_state: "PUBLISHED",
          feed_board_id: j.source_id,
          accepts_freshers: j.accepts_freshers,
          internship: j.internship,
          has_verified_source: true,
          source_url: null,
          application_url: null,
        },
        { alreadyPublic: true },
      );
      const search = appendJobSearchAliases(
        key([j.title, j.company_name, j.location, ...record.skills].join(" ")),
      );
      const jobRid = priorJobs.get(j.id) ?? ++rid;
      ss.push({
        sql: "INSERT INTO public_jobs(rowid,id,company_id,source_id,company_slug,role_slug,title,company,location,workMode,experience,postedAt,expires_at,search_text,record_json,model_generation) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id,title=excluded.title,company=excluded.company,location=excluded.location,workMode=excluded.workMode,experience=excluded.experience,postedAt=excluded.postedAt,expires_at=excluded.expires_at,search_text=excluded.search_text,record_json=excluded.record_json,model_generation=excluded.model_generation",
        args: [
          jobRid,
          j.id,
          j.company_id,
          j.source_id,
          j.company_slug,
          j.role_slug,
          j.title,
          j.company_name,
          j.location,
          j.work_mode,
          j.experience_requirement,
          j.published_at,
          expires,
          search,
          JSON.stringify(record),
          generation,
        ],
      });
      if (details.has(j.id))
        ss.push({
          sql: "INSERT INTO public_job_details(rowid,id,description,content_hash) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET description=excluded.description,content_hash=excluded.content_hash WHERE public_job_details.content_hash<>excluded.content_hash",
          args: [jobRid, j.id, details.get(j.id), j.content_hash],
        });
      if (ss.length >= 100) await flush();
    }
    await flush();
    options.onProgress?.({ stage: "jobs-written", rows: inputRows });
    await tx.execute({
      sql:
        "DELETE FROM public_jobs WHERE expires_at<=? OR (" +
        (options.sourceId ? "source_id=? AND " : "") +
        "model_generation<>?)",
      args: options.sourceId
        ? [now.toISOString(), options.sourceId, generation]
        : [now.toISOString(), generation],
    });
    await tx.execute({
      sql: "DELETE FROM public_job_details WHERE id NOT IN (SELECT id FROM public_jobs)",
    });
    // Single slim-row pass for all sort orders, source-expiry groups and facets.
    const hot: any[] = [];
    let hotAfter = 0;
    while (true) {
      const r = await tx.execute({
        sql: "SELECT rowid AS rid,record_json,expires_at FROM public_jobs WHERE rowid>? ORDER BY rowid LIMIT 200",
        args: [hotAfter],
      });
      if (!r.rows.length) break;
      for (const row of r.rows)
        hot.push({
          rid: Number(row.rid),
          ...parse(row.record_json, {}),
          expires_at: row.expires_at,
        });
      hotAfter = Number(r.rows.at(-1).rid);
      if (r.rows.length < 200) break;
    }
    const membershipHash = await publicMembershipHash(hot, companyRecords);
    const oldMembership = await tx.execute({
      sql: "SELECT key,value FROM catalogue_meta WHERE key IN ('public_membership_hash','public_set_count')",
    });
    const rebuildSets =
      oldMembership.rows.find((r: any) => r.key === "public_membership_hash")
        ?.value !== membershipHash;
    const previousSetCount = Number(
      oldMembership.rows.find((r: any) => r.key === "public_set_count")
        ?.value ?? 0,
    );
    const sets = new Map<string, Set<number>>();
    const add = (k: string, id: number) => {
      if (!rebuildSets) return;
      let s = sets.get(k);
      if (!s) {
        s = new Set();
        sets.set(k, s);
      }
      s.add(id);
    };
    const prefix = (kind: string, text: string, id: number) => {
      if (!rebuildSets) return;
      for (const term of new Set(tokens(text)))
        for (let n = 2; n <= Math.min(64, term.length); n++)
          add(kind + ":" + term.slice(0, n), id);
    };
    const expiry = new Map<number, number[]>(),
      posted = new Map<number, number[]>(),
      byCompany = new Map<string, any[]>();
    for (const j of hot) {
      const e = Date.parse(j.expires_at);
      if (!expiry.has(e)) expiry.set(e, []);
      expiry.get(e)!.push(j.rid);
      const at = Date.parse(j.published_at);
      if (Number.isFinite(at)) {
        if (!posted.has(at)) posted.set(at, []);
        posted.get(at)!.push(j.rid);
      }
      const group = byCompany.get(j.company_id) ?? [];
      group.push(j);
      byCompany.set(j.company_id, group);
      prefix("location", j.location ?? "", j.rid);
      prefix("employer", j.company_name, j.rid);
      add("employerId:" + j.company_id, j.rid);
      add("work:" + key(j.work_mode ?? ""), j.rid);
      if (j.accepts_freshers === 1) add("experience:freshers", j.rid);
      if (j.internship === 1) add("experience:internship", j.rid);
    }
    let crid = Math.max(
      Number(previousHigh?.company_highwater ?? 0),
      0,
      ...priorCompanyRid.values(),
    );
    const companies: HotManifest["companies"] = [];
    for (const [id, jobs] of [...byCompany].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const c = companyRecords.get(id);
      if (!c) throw Error("HOT_COMPANY_MISSING");
      const companyRid = priorCompanyRid.get(id) ?? ++crid;
      const record = { ...c, liveJobCount: jobs.length };
      ss.push({
        sql: "INSERT INTO public_companies(rowid,id,profile_path,name,search_text,record_json,eligibility_json,model_generation) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET profile_path=excluded.profile_path,name=excluded.name,search_text=excluded.search_text,record_json=excluded.record_json,eligibility_json=excluded.eligibility_json,model_generation=excluded.model_generation",
        args: [
          companyRid,
          id,
          c.profilePath,
          c.name,
          key([c.name, c.industry].filter(Boolean).join(" ")),
          JSON.stringify(record),
          await compressPublicIndex(
            JSON.stringify(jobs.map((j: any) => Date.parse(j.expires_at))),
          ),
          generation,
        ],
      });
      companies.push({
        rid: companyRid,
        id,
        name: c.name,
        location: jobs[0].location ?? null,
        logoUrl: c.logoUrl ?? null,
        city: c.city ?? null,
        country: c.country ?? null,
        industry: c.industry ?? null,
        addedAt: c.addedAt ?? null,
        jobs: jobs.map((j: any) => j.rid),
      });
      prefix("city", [c.city, c.country].filter(Boolean).join(" "), companyRid);
      if (c.industry) add("industry:" + key(c.industry), companyRid);
      if (c.addedAt) add("companyAdded", companyRid);
      if (ss.length >= 100) await flush();
    }
    await flush();
    await tx.execute({
      sql: "DELETE FROM public_companies WHERE model_generation<>?",
      args: [generation],
    });
    for (const kind of rebuildSets ? ["jobs", "companies"] : []) {
      options.onProgress?.({ stage: "fts", kind });
      // Hot FTS triggers update only changed search text; descriptions never enter FTS.
      // Materialize exact FTS5 unicode61 prefix postings, deduplicating column/offset.
      // This maintenance-only vocabulary pass never reads historical jobs.
      if (hot.length <= 100) {
        const vocab = await tx.execute({
          sql: `SELECT DISTINCT term,doc FROM public_${kind}_vocab`,
        });
        for (const { term, doc } of vocab.rows)
          for (let n = 2; n <= Math.min(64, String(term).length); n++)
            add(
              (kind === "jobs" ? "job" : "company") +
                ":" +
                String(term).slice(0, n),
              Number(doc),
            );
      } else {
        const terms = (
          await tx.execute({ sql: `SELECT term,cnt FROM public_${kind}_terms` })
        ).rows;
        // Disjoint token ranges bound each HTTP result and visit each posting once.
        // Keyset-paging GROUP BY(term,doc) repeatedly scanned the remaining FTS tail.
        const ranges: Array<[string, string | null]> = [];
        let begin = 0,
          size = 0;
        for (let i = 0; i < terms.length; i++) {
          if (size && size + Number(terms[i].cnt) > 10000) {
            ranges.push([String(terms[begin].term), String(terms[i].term)]);
            begin = i;
            size = 0;
          }
          size += Number(terms[i].cnt);
        }
        if (terms.length) ranges.push([String(terms[begin].term), null]);
        for (const [start, end] of ranges) {
          const vocab = await tx.execute({
            sql: `SELECT DISTINCT term,doc FROM public_${kind}_vocab WHERE term>=?${end ? " AND term<?" : ""}`,
            args: end ? [start, end] : [start],
          });
          for (const { term, doc } of vocab.rows)
            for (let n = 2; n <= Math.min(64, String(term).length); n++)
              add(
                (kind === "jobs" ? "job" : "company") +
                  ":" +
                  String(term).slice(0, n),
                Number(doc),
              );
        }
      }
    }
    if (rebuildSets) {
      let afterKey = "";
      while (true) {
        const old = await tx.execute({
          sql: "SELECT key FROM public_sets WHERE key>? ORDER BY key LIMIT 1000",
          args: [afterKey],
        });
        for (const row of old.rows)
          if (!sets.has(row.key)) {
            ss.push({
              sql: "DELETE FROM public_sets WHERE key=?",
              args: [row.key],
            });
            if (ss.length >= 100) await flush();
          }
        if (old.rows.length < 1000) break;
        afterKey = String(old.rows.at(-1).key);
      }
      await flush();
    }
    for (const [k, s] of sets) {
      ss.push({
        sql: "INSERT INTO public_sets(key,members,n) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET members=excluded.members,n=excluded.n WHERE public_sets.members<>excluded.members OR public_sets.n<>excluded.n",
        args: [
          k,
          await compressPublicIndex(
            JSON.stringify([...s].sort((a, b) => a - b)),
          ),
          s.size,
        ],
      });
      if (ss.length >= 100) await flush();
    }
    await flush();
    const exactIndia = new Set<number>(
      hot
        .filter((j) => tokens(j.location ?? "").includes("india"))
        .map((j) => j.rid),
    );
    const indiaWasPresent =
      (
        await tx.execute({
          sql: "SELECT n FROM public_sets WHERE key='locationCountry:india'",
        })
      ).rows.length > 0;
    await tx.execute({
      sql: "INSERT INTO public_sets(key,members,n)VALUES('locationCountry:india',?,?) ON CONFLICT(key)DO UPDATE SET members=excluded.members,n=excluded.n WHERE public_sets.members<>excluded.members OR public_sets.n<>excluded.n",
      args: [
        await compressPublicIndex(
          JSON.stringify([...exactIndia].sort((a, b) => a - b)),
        ),
        exactIndia.size,
      ],
    });
    const totalSetCount = rebuildSets
      ? sets.size + 1
      : previousSetCount + (indiaWasPresent ? 0 : 1);
    options.onProgress?.({ stage: "sets-written", sets: totalSetCount });
    const sortKeys = new Map(hot.map((j) => [j.rid, key(j.company_name)]));
    const order: Record<string, number[]> = {};
    for (const sort of ["checked", "posted", "company"]) {
      await tx.execute({ sql: "SELECT 1" });
      order[sort] = [...hot]
        .sort((a, b) =>
          sort === "checked"
            ? String(b.last_checked_at).localeCompare(
                String(a.last_checked_at),
              ) || a.id.localeCompare(b.id)
            : sort === "posted"
              ? String(b.published_at ?? "").localeCompare(
                  String(a.published_at ?? ""),
                ) || a.id.localeCompare(b.id)
              : sortKeys.get(a.rid)!.localeCompare(sortKeys.get(b.rid)!) ||
                a.title.localeCompare(b.title) ||
                a.id.localeCompare(b.id),
        )
        .map((j) => j.rid);
    }
    await tx.execute({ sql: "SELECT 1" });
    const manifest: HotManifest = {
      version: HOT_VERSION,
      generation,
      ...(options.localScenarioSize
        ? { localScenarioSize: options.localScenarioSize }
        : {}),
      cursorSecret: crypto.randomUUID() + crypto.randomUUID(),
      builtAt: now.toISOString(),
      order,
      expiry: [...expiry],
      posted: [...posted],
      companies,
      companyOrder: {
        name: [...companies]
          .sort(
            (a, b) =>
              key(a.name).localeCompare(key(b.name)) ||
              a.id.localeCompare(b.id),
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
    options.onProgress?.({ stage: "publishing", rows: hot.length });
    await tx.execute({
      sql: "INSERT INTO public_catalogue_state(id,manifest) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET manifest=excluded.manifest",
      args: [await compressPublicIndex(JSON.stringify(manifest))],
    });
    await tx.execute({
      sql: "INSERT INTO catalogue_meta(key,value)VALUES('public_model',?) ON CONFLICT(key)DO UPDATE SET value=excluded.value",
      args: [HOT_VERSION],
    });
    await tx.execute({
      sql: "INSERT INTO catalogue_meta(key,value)VALUES('public_membership_hash',?) ON CONFLICT(key)DO UPDATE SET value=excluded.value",
      args: [membershipHash],
    });
    await tx.execute({
      sql: "INSERT INTO catalogue_meta(key,value)VALUES('public_set_count',?) ON CONFLICT(key)DO UPDATE SET value=excluded.value",
      args: [String(totalSetCount)],
    });
    await tx.execute({
      sql: "INSERT INTO public_rowid_sequence(id,highwater,company_highwater)VALUES(1,?,?) ON CONFLICT(id)DO UPDATE SET highwater=excluded.highwater,company_highwater=excluded.company_highwater",
      args: [rid, crid],
    });
    await tx.execute({
      sql: "INSERT INTO catalogue_meta(key,value)VALUES('public_generation',?) ON CONFLICT(key)DO UPDATE SET value=excluded.value",
      args: [generation],
    });
    await tx.execute({
      sql: "INSERT INTO catalogue_meta(key,value)VALUES('public_origin',?) ON CONFLICT(key)DO UPDATE SET value=excluded.value",
      args: [options.publicationOrigin ?? "local"],
    });
    await tx.commit();
    // This must fail the caller visibly if CDN invalidation fails after publication.
    if (options.purge) await options.purge(generation);
    return {
      version: HOT_VERSION,
      generation,
      inputRows,
      detailRowsRead,
      jobs: hot.length,
      companies: companies.length,
      sets: totalSetCount,
      rebuildSets,
      manifestBytes: new TextEncoder().encode(JSON.stringify(manifest)).length,
      ms: Date.now() - start,
      historicalJobsModified: 0,
    };
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  }
}
/** Manual/ingest hook for physical source expiry cleanup. No scheduler installed.
 * Read requests independently exclude expiry groups, so they never serve expired
 * rows while waiting for the next explicit maintenance invocation. */
export const expirePublicCatalogue = (
  db: HotWriter,
  now = new Date(),
  purge?: (g: string) => Promise<void>,
) => rebuildPublicCatalogue(db, { now, ...(purge ? { purge } : {}) });
