import { keysetPage } from "./hotCursor.ts";
import { expandPublicIndex } from "./publicIndexCodec.ts";
import type {
  CatalogueDatabase,
  CatalogueStatement,
} from "./publicCatalogue.ts";
import {
  normaliseJobSearchAliases,
  shortJobSearchResult,
} from "./catalogueSearch.ts";
import { expandDescription } from "./descriptionCodec.ts";
export const HOT_VERSION = "eligible-public-v1";
export const HOT_TTL = 12 * 3600000;
export const key = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\bbangalore\b/g, "bengaluru")
    .replace(/\bgurgaon\b/g, "gurugram")
    .replace(/\s+/g, " ")
    .trim();
export function tokens(s: string): string[] {
  return normaliseJobSearchAliases(key(s)).match(/[\p{L}\p{N}]+/gu) ?? [];
}
export type HotManifest = {
  sourceGroups?: Array<[string, number[]]>;
  version: string;
  generation: string;
  builtAt: string;
  cursorSecret: string;
  localScenarioSize?: number;
  order: Record<string, number[]>;
  expiry: Array<[number, number[]]>;
  posted: Array<[number, number[]]>;
  companies: Array<{
    rid: number;
    id: string;
    name: string;
    location: string | null;
    logoUrl: string | null;
    city: string | null;
    country: string | null;
    industry: string | null;
    addedAt: string | null;
    jobs: number[];
  }>;
  companyOrder: Record<string, number[]>;
};
export function pageOptions(p: URLSearchParams) {
  const offset = Number(p.get("offset") ?? 0),
    limit = Number(p.get("limit") ?? 24);
  if (
    !Number.isSafeInteger(offset) ||
    offset !== 0 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 24
  )
    throw Error("INVALID_QUERY");
  return { n: limit };
}
const manifestScopes = new WeakMap<
  object,
  { generation: string; until: number; promise: Promise<HotManifest> }
>();
async function readManifest(db: CatalogueDatabase, now: number) {
  const load = async () => {
    const state = await db.execute({
      sql: "SELECT manifest FROM public_catalogue_state WHERE id=1",
    });
    if (!state.rows[0]) throw Error("CATALOGUE_HOT_MODEL_NOT_READY");
    const m: HotManifest = JSON.parse(
      await expandPublicIndex(state.rows[0].manifest),
    );
    if (m.version !== HOT_VERSION) throw Error("CATALOGUE_HOT_MODEL_NOT_READY");
    if (db.publicGeneration && m.generation !== db.publicGeneration)
      throw Error("CATALOGUE_GENERATION_CHANGED");
    return m;
  };
  if (!db.cacheScope || !db.publicGeneration) return load();
  const entry = manifestScopes.get(db.cacheScope);
  if (entry?.generation === db.publicGeneration && entry.until > now)
    return entry.promise;
  const promise = load();
  manifestScopes.set(db.cacheScope, {
    generation: db.publicGeneration,
    until: now + HOT_TTL,
    promise,
  });
  try {
    return await promise;
  } catch (e) {
    if (manifestScopes.get(db.cacheScope)?.promise === promise)
      manifestScopes.delete(db.cacheScope);
    throw e;
  }
}
/** Eligible-only materialized membership sets. FTS prefix postings are prepared
 * from the hot FTS5 vocabulary at rebuild, never from historical descriptions.
 * Request work reads one indexed row per term and bounded slim rows. This trades
 * response-to-DB bytes/CPU for cheap rowsRead; benchmark bytes as well as rows. */
export async function hotCatalogueRead(
  db: CatalogueDatabase,
  url: URL,
  now = new Date(),
): Promise<any> {
  const p = url.searchParams,
    action = p.get("action") ?? "jobs";
  pageOptions(p);
  for (const [k, v] of p)
    if (k !== "cursor" && v.length > (k === "path" ? 800 : 2000))
      throw Error("INVALID_QUERY");
  const guard = shortJobSearchResult(url);
  if (guard) return guard;
  let clocks: Record<string, { checked: string; expires: string }> = {};
  const loadClocks = async (ids?: string[]) => {
    if (!db.publicIncremental) return {};
    if (ids && ids.length === 0) return {};
    const scoped = ids && ids.length <= 50;
    const sql = scoped
      ? "SELECT json_object(" +
        ids.map(() => "?,json_extract(clocks,?)").join(",") +
        ") AS clocks FROM public_incremental_runtime WHERE id=1"
      : "SELECT CASE WHEN packed_clocks='{}' THEN clocks ELSE packed_clocks END AS clocks FROM public_incremental_runtime WHERE id=1";
    const args = scoped
      ? ids.flatMap((id) => [id, "$." + JSON.stringify(id)])
      : [];
    return JSON.parse(
      await expandPublicIndex(
        String((await db.execute({ sql, args })).rows[0]?.clocks ?? "{}"),
      ),
    );
  };
  if (action === "job") {
    const args: any[] = p.has("id")
      ? [p.get("id")!]
      : [p.get("company") ?? "", p.get("role") ?? ""];
    const r = await db.execute({
      sql: `SELECT rowid AS rid,record_json,expires_at FROM public_jobs WHERE (${p.has("id") ? "id=?" : "company_slug=? AND role_slug=?"}) ${db.publicIncremental ? "" : "AND expires_at>?"} LIMIT 1`,
      args: db.publicIncremental ? args : [...args, now.toISOString()],
    });
    const row = r.rows[0];
    if (!row) return { job: null };
    const record = JSON.parse(row.record_json);
    clocks = await loadClocks([record.source_id]);
    const clock = clocks[record.source_id];
    if (db.publicIncremental && (!clock || clock.expires <= now.toISOString()))
      return { job: null };
    if (clock) {
      record.last_checked_at = clock.checked;
      row.expires_at = clock.expires;
    }

    const d = await db.execute({
      sql: "SELECT description FROM public_job_details WHERE id=?",
      args: [p.get("id") ?? JSON.parse(row.record_json).id],
    });
    if (!d.rows[0]) return { job: null };
    return {
      job: {
        ...record,
        description: await expandDescription(
          String(d.rows[0]?.description ?? ""),
        ),
      },
      validUntil: row.expires_at,
    };
  }
  if (action === "company") {
    const r = await db.execute({
      sql: `SELECT record_json,eligibility_json FROM public_companies WHERE ${p.has("id") ? "id=?" : "profile_path=?"} LIMIT 1`,
      args: [p.get("id") ?? p.get("path") ?? ""],
    });
    const row = r.rows[0];
    if (!row) return { company: null };
    const eligibility = JSON.parse(
      await expandPublicIndex(row.eligibility_json),
    );
    clocks = await loadClocks(
      Array.isArray(eligibility) ? [] : Object.keys(eligibility.sources ?? {}),
    );
    const expiry: number[] = Array.isArray(eligibility)
      ? eligibility.filter((at: number) => at > +now)
      : Object.entries(eligibility.sources ?? {}).flatMap(([id, n]) => {
          const c = clocks[id];
          return c && c.expires > now.toISOString()
            ? Array(Number(n)).fill(Date.parse(c.expires))
            : [];
        });
    return {
      company: expiry.length
        ? { ...JSON.parse(row.record_json), liveJobCount: expiry.length }
        : null,
      validUntil: expiry.length
        ? new Date(Math.min(...expiry)).toISOString()
        : now.toISOString(),
    };
  }
  const [m, loadedClocks] = await Promise.all([
    readManifest(db, +now),
    loadClocks(),
  ]);
  clocks = loadedClocks;
  const effectiveExpiry: Array<[number, number[]]> =
    db.publicIncremental && m.sourceGroups
      ? m.sourceGroups.map(([id, ids]) => [
          Date.parse(clocks[id]?.expires ?? "1970-01-01"),
          ids,
        ])
      : m.expiry;
  const alive = new Set<number>();
  for (const [until, ids] of effectiveExpiry)
    if (until > now.getTime()) for (const id of ids) alive.add(id);
  const liveCompanies = m.companies.filter((c) =>
      c.jobs.some((id) => alive.has(id)),
    ),
    companyByRid = new Map(liveCompanies.map((c) => [c.rid, c]));
  const meta = {
    modelVersion: HOT_VERSION,
    generation: m.generation,
    validUntil: new Date(
      Math.min(
        now.getTime() + HOT_TTL,
        ...effectiveExpiry
          .filter(([until]) => until > now.getTime())
          .map(([until]) => until),
      ),
    ).toISOString(),
  };
  async function set(k: string) {
    const r = await db.execute({
      sql: "SELECT members FROM public_sets WHERE key=?",
      args: [k],
    });
    return new Set<number>(
      r.rows[0] ? JSON.parse(await expandPublicIndex(r.rows[0].members)) : [],
    );
  }
  async function termSet(kind: string, text: string) {
    const ts = [...new Set(tokens(text))];
    if (ts.length > 12 || ts.some((t) => t.length < 2 || t.length > 64))
      return new Set<number>();
    let result: Set<number> | undefined;
    for (const t of ts) {
      const s = await set(kind + ":" + t);
      result = result ? new Set([...result].filter((id) => s.has(id))) : s;
    }
    return result ?? new Set<number>();
  }
  const rowsByRid = async (table: string, ids: number[]) => {
    if (!ids.length) return [];
    const r = await db.execute({
      sql: `SELECT rowid AS rid,record_json FROM ${table} WHERE rowid IN (${ids.map(() => "?").join(",")})`,
      args: ids,
    });
    const records = new Map(
      r.rows.map((r: any) => [
        Number(r.rid),
        (() => {
          const record = JSON.parse(r.record_json);
          const clock = clocks[record.source_id];
          if (clock) record.last_checked_at = clock.checked;
          return record;
        })(),
      ]),
    );
    if (ids.some((id) => !records.has(id)))
      throw Error("CATALOGUE_GENERATION_CHANGED");
    return ids.map((id) => records.get(id));
  };
  const countCompany = (c: HotManifest["companies"][number]) =>
    c.jobs.filter((id) => alive.has(id)).length;
  if (action === "health")
    return { ready: true, storage: "eligible-public", ...meta };
  if (action === "counts") return { companies: liveCompanies.length, ...meta };
  if (action === "facets")
    return {
      companies: liveCompanies.map((c) => [c.name, countCompany(c)]),
      featured: [...liveCompanies]
        .sort((a, b) => countCompany(b) - countCompany(a))
        .slice(0, 3)
        .map((c) => ({
          id: c.id,
          name: c.name,
          count: countCompany(c),
          location: c.location,
          logoUrl: c.logoUrl,
        })),
      total: alive.size,
      locations: [
        ...new Set(liveCompanies.map((c) => c.location).filter(Boolean)),
      ],
      ...meta,
    };
  if (action === "company_facets")
    return {
      total: liveCompanies.length,
      added: liveCompanies.filter((c) => c.addedAt).length,
      industries: [
        ...new Set(liveCompanies.map((c) => c.industry).filter(Boolean)),
      ].sort(),
      locations: [
        ...new Set(
          liveCompanies
            .flatMap((c) => [c.city, c.country])
            .filter((v) => v && v !== "Unknown" && v !== "Unspecified"),
        ),
      ].sort(),
      ...meta,
    };
  if (action === "company_activity") {
    let ids: any;
    try {
      ids = JSON.parse(p.get("ids") ?? "[]");
    } catch {
      throw Error("INVALID_QUERY");
    }
    if (
      !Array.isArray(ids) ||
      ids.length > 12 ||
      ids.some((v) => typeof v !== "string" || v.length > 100)
    )
      throw Error("INVALID_QUERY");
    return {
      rows: liveCompanies
        .filter((c) => ids.includes(c.id))
        .map((c) => ({ id: c.id, count: countCompany(c) })),
      ...meta,
    };
  }
  if (action === "companies") {
    let candidates = new Set(liveCompanies.map((c) => c.rid));
    const and = (s: Set<number>) => {
      candidates = new Set([...candidates].filter((id) => s.has(id)));
    };
    if (p.get("query")) and(await termSet("company", p.get("query")!));
    if (p.get("city")) and(await termSet("city", p.get("city")!));
    if (p.get("industry"))
      and(await set("industry:" + key(p.get("industry")!)));
    if (p.get("added") === "1") and(await set("companyAdded"));
    if (p.has("saved")) throw Error("INVALID_QUERY");
    const order = m.companyOrder[
      p.get("sort") === "name" ? "name" : "recent"
    ]!.filter((id) => candidates.has(id));
    const page = await keysetPage(order, p, m.generation, m.cursorSecret);
    return {
      rows: (await rowsByRid("public_companies", page.ids)).map(
        (r: any, i: number) => ({
          ...r,
          liveJobCount: countCompany(companyByRid.get(page.ids[i]!)!),
        }),
      ),
      total: order.length,
      nextCursor: page.nextCursor,
      maxPages: 20,
      ...meta,
    };
  }
  if (action !== "jobs") throw Error("UNKNOWN_ACTION");
  let candidates = alive;
  const and = (s: Set<number>) => {
    candidates = new Set([...candidates].filter((id) => s.has(id)));
  };
  if (p.get("query")) and(await termSet("job", p.get("query")!));
  if (p.get("location"))
    and(
      key(p.get("location")!) === "india"
        ? await set("locationCountry:india")
        : await termSet("location", p.get("location")!),
    );
  if (p.get("company")) and(await termSet("employer", p.get("company")!));
  if (p.get("companyId")) and(await set("employerId:" + p.get("companyId")));
  if (p.get("workMode")) and(await set("work:" + key(p.get("workMode")!)));
  if (p.get("experience")) {
    if (!["internship", "freshers"].includes(p.get("experience")!))
      throw Error("INVALID_QUERY");
    and(await set("experience:" + p.get("experience")));
  }
  if (p.get("exclude")) {
    const r = await db.execute({
      sql: "SELECT rowid AS rid FROM public_jobs WHERE id=?",
      args: [p.get("exclude")!],
    });
    for (const row of r.rows) candidates.delete(Number(row.rid));
  }
  const counts: Record<string, number> = { "": candidates.size };
  const postedSets = new Map<number, Set<number>>();
  for (const day of [1, 7, 30]) {
    const s = new Set<number>();
    for (const [at, ids] of m.posted)
      if (at >= now.getTime() - day * 86400000 && at <= now.getTime())
        for (const id of ids) if (candidates.has(id)) s.add(id);
    counts[String(day)] = s.size;
    postedSets.set(day, s);
  }
  const posted = p.get("posted");
  if (posted) {
    if (!["1", "7", "30"].includes(posted)) throw Error("INVALID_QUERY");
    candidates = postedSets.get(Number(posted))!;
  }
  const sort = p.get("sort") ?? "checked";
  if (!["checked", "posted", "company"].includes(sort))
    throw Error("INVALID_QUERY");
  let baseOrder = m.order[sort]!;
  if (sort === "checked" && db.publicIncremental && m.sourceGroups) {
    const checked = new Map<number, string>();
    for (const [source, ids] of m.sourceGroups)
      for (const id of ids) checked.set(id, clocks[source]?.checked ?? "");
    baseOrder = [...baseOrder].sort((a, b) =>
      (checked.get(b) ?? "").localeCompare(checked.get(a) ?? ""),
    );
  }
  const ids = baseOrder.filter((id) => candidates.has(id)),
    page = await keysetPage(ids, p, m.generation, m.cursorSecret);
  const remote = p.get("companyId") ? await set("work:remote") : undefined;
  return {
    rows: await rowsByRid("public_jobs", page.ids),
    total: ids.length,
    postedCounts: counts,
    nextCursor: page.nextCursor,
    maxPages: 20,
    ...(remote
      ? { remoteTotal: [...candidates].filter((id) => remote.has(id)).length }
      : {}),
    ...meta,
  };
}
