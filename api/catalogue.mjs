var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
import { get } from "@vercel/blob";
import { gunzipSync } from "node:zlib";
function normaliseJobSearchAliases(text) {
  return text.replace(new RegExp("(?<![\\p{L}\\p{N}])c\\+\\+(?![\\p{L}\\p{N}])", "giu"), "cpp").replace(new RegExp("(?<![\\p{L}\\p{N}])c#(?![\\p{L}\\p{N}])", "giu"), "csharp").replace(new RegExp("(?<![\\p{L}\\p{N}])\\.net(?![\\p{L}\\p{N}])", "giu"), "dotnet");
}
function shortJobSearchResult(url) {
  if ((url.searchParams.get("action") ?? "jobs") !== "jobs") return null;
  const q = (url.searchParams.get("query") ?? "").trim();
  if (!q || q.length > 160) return null;
  const searchNotice = !/[\p{L}\p{N}]/u.test(q) ? "Use a job title, skill or company name." : (normaliseJobSearchAliases(q).match(/[\p{L}\p{N}]/gu) ?? []).length < 2 ? "Type at least 2 characters to search." : "";
  return searchNotice ? {
    rows: [],
    total: 0,
    postedCounts: { "": 0, "1": 0, "7": 0, "30": 0 },
    searchNotice
  } : null;
}
const parameters = {
  jobs: [
    "query",
    "company",
    "companyId",
    "exclude",
    "location",
    "workMode",
    "experience",
    "sort",
    "posted",
    "offset",
    "limit"
  ],
  job: ["id", "company", "role"],
  company: ["id", "path"],
  companies: ["query", "city", "industry", "added", "sort", "offset", "limit"],
  facets: [],
  company_facets: [],
  counts: []
};
function publicCatalogueCacheKey(url) {
  const action = url.searchParams.get("action") ?? "jobs", allowed = parameters[action];
  if (!allowed) return null;
  for (const [key] of url.searchParams)
    if (key !== "action" && !allowed.includes(key)) return null;
  const params = new URLSearchParams(url.searchParams);
  for (const key of ["query", "location", "company", "city"]) if (params.has(key)) params.set(key, params.get(key).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\bbangalore\b/g, "bengaluru").replace(/\s+/g, " ").trim());
  params.set("action", action);
  params.sort();
  return url.origin + url.pathname + "?" + params.toString();
}
function publicCatalogueCacheAge(action, value, now = Date.now()) {
  let age = ["facets", "company_facets", "counts", "companies"].includes(action) ? 36e5 : 36e5;
  const jobs = action === "job" ? [value == null ? void 0 : value.job] : action === "jobs" ? value == null ? void 0 : value.rows : [];
  for (const job of jobs ?? []) {
    if ((job == null ? void 0 : job.status) === "OPEN") {
      const checked = Date.parse(job.last_checked_at ?? "");
      if (!Number.isFinite(checked)) return 0;
      age = Math.min(age, checked + 72 * 36e5 - now);
    }
  }
  return Math.max(0, age);
}
class PublicCatalogueCache {
  constructor(maxBytes = 4 * 1024 * 1024, maxEntries = 48) {
    __publicField(this, "entries", /* @__PURE__ */ new Map());
    __publicField(this, "bytes", 0);
    this.maxBytes = maxBytes;
    this.maxEntries = maxEntries;
  }
  get(key, now = Date.now()) {
    var _a;
    return ((_a = this.getEntry(key, now)) == null ? void 0 : _a.text) ?? null;
  }
  getEntry(key, now = Date.now()) {
    if (!key) return null;
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expires <= now) {
      this.remove(key);
      return null;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return { ...entry };
  }
  set(key, text, age, now = Date.now()) {
    if (!key || age <= 0 || text.length * 2 > Math.min(3e6, this.maxBytes))
      return;
    this.remove(key);
    while (this.entries.size && (this.entries.size >= this.maxEntries || this.bytes + text.length * 2 > this.maxBytes))
      this.remove(this.entries.keys().next().value);
    this.entries.set(key, { text, expires: now + age });
    this.bytes += text.length * 2;
  }
  remove(key) {
    const old = this.entries.get(key);
    if (old) {
      this.bytes -= old.text.length * 2;
      this.entries.delete(key);
    }
  }
}
class CatalogueBusyError extends Error {
  constructor() {
    super("CATALOGUE_BUSY");
  }
}
class PublicCatalogueFlights {
  constructor(maxPending = 64) {
    __publicField(this, "pending", /* @__PURE__ */ new Map());
    this.maxPending = maxPending;
  }
  run(key, load) {
    if (!key) return Promise.resolve().then(load);
    const existing = this.pending.get(key);
    if (existing) return existing;
    if (this.pending.size >= this.maxPending)
      return Promise.reject(new CatalogueBusyError());
    const task = Promise.resolve().then(load).finally(() => {
      this.pending.delete(key);
    });
    this.pending.set(key, task);
    return task;
  }
}
function searchKey(value) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f\u200b-\u200d\ufeff]/g, "").toLowerCase().replace(/\bbangalore\b/g, "bengaluru").replace(/\bgurgaon\b/g, "gurugram").replace(/\s+/g, " ").trim();
}
function snapshotRead(snapshot, url, now = /* @__PURE__ */ new Date()) {
  const p = url.searchParams, action = p.get("action") ?? "jobs", cutoff = new Date(now.getTime() - 72 * 36e5).toISOString();
  const metadata = { fallback: true, snapshotAt: snapshot.createdAt };
  const current = snapshot.jobs.filter(
    (j) => j.status === "OPEN" && j.source_enabled !== 0 && j.last_checked_at >= cutoff
  );
  const n = Math.min(100, Math.max(1, Number(p.get("limit")) || 24)), offset = Number(p.get("offset") ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1e6)
    throw Error("INVALID_QUERY");
  const text = (k) => searchKey(p.get(k) ?? "");
  const guarded = shortJobSearchResult(url);
  if (guarded) return { ...guarded, ...metadata };
  if (action === "job") {
    const job = current.find(
      (j) => p.has("id") ? j.id === p.get("id") : j.company_slug === p.get("company") && j.role_slug === p.get("role")
    );
    return { job: job ?? null, ...metadata };
  }
  if (action === "company")
    return {
      company: snapshot.companies.find(
        (c) => p.has("id") ? c.id === p.get("id") : c.profilePath === p.get("path")
      ) ?? null,
      ...metadata
    };
  if (action === "companies") {
    const q = text("query"), city = text("city"), industry = p.get("industry");
    const rows2 = snapshot.companies.filter(
      (c) => (!q || searchKey(c.name + " " + (c.industry ?? "")).includes(q)) && (!city || searchKey((c.city ?? "") + " " + (c.country ?? "")).includes(city)) && (!industry || c.industry === industry) && (!p.get("added") || !!c.addedAt)
    );
    rows2.sort(
      (a, b) => p.get("sort") === "name" ? searchKey(a.name).localeCompare(searchKey(b.name)) : (b.addedAt ?? "").localeCompare(a.addedAt ?? "") || searchKey(a.name).localeCompare(searchKey(b.name))
    );
    return {
      rows: rows2.slice(offset, offset + n),
      total: rows2.length,
      ...metadata
    };
  }
  if (action === "counts")
    return { companies: snapshot.companies.length, ...metadata };
  if (action === "company_facets")
    return {
      total: snapshot.companies.length,
      added: snapshot.companies.filter((c) => c.addedAt).length,
      industries: [
        ...new Set(snapshot.companies.map((c) => c.industry).filter(Boolean))
      ].sort(),
      locations: [
        ...new Set(
          snapshot.companies.flatMap((c) => [c.city, c.country]).filter(Boolean)
        )
      ].sort(),
      ...metadata
    };
  if (action === "facets") {
    const groups = /* @__PURE__ */ new Map();
    for (const j of current) {
      const c = groups.get(j.company_id) ?? {
        id: j.company_id,
        name: j.company_name,
        count: 0,
        location: j.location,
        logoUrl: j.company_logo_url
      };
      c.count++;
      groups.set(j.company_id, c);
    }
    const rows2 = [...groups.values()];
    return {
      companies: rows2.sort((a, b) => a.name.localeCompare(b.name)).map((c) => [c.name, c.count]),
      featured: [...rows2].sort((a, b) => b.count - a.count).slice(0, 3),
      total: current.length,
      locations: [...new Set(current.map((j) => j.location).filter(Boolean))],
      ...metadata
    };
  }
  if (action !== "jobs") throw Error("FALLBACK_ACTION_UNAVAILABLE");
  const query = normaliseJobSearchAliases(text("query")), terms = query.match(/[\p{L}\p{N}]+/gu) ?? [];
  const match = (j) => {
    const hay = normaliseJobSearchAliases(
      searchKey(
        [j.title, j.company_name, j.location, ...j.skills ?? []].join(" ")
      )
    );
    return terms.every(
      (t) => hay.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(t))
    ) && (!text("company") || searchKey(j.company_name).includes(text("company"))) && (!p.get("companyId") || j.company_id === p.get("companyId")) && (!p.get("exclude") || j.id !== p.get("exclude")) && (!text("location") || searchKey(j.location ?? "").includes(text("location"))) && (!p.get("workMode") || j.work_mode === p.get("workMode")) && (!p.get("experience") || (p.get("experience") === "internship" ? /intern/i.test(j.title + " " + j.employment_type) : j.accepts_freshers === 1));
  };
  const matched = current.filter(match);
  const postedCounts = { "": matched.length };
  for (const day of [1, 7, 30])
    postedCounts[day] = matched.filter(
      (j) => j.published_at && Date.parse(j.published_at) >= now.getTime() - day * 864e5 && Date.parse(j.published_at) <= now.getTime()
    ).length;
  const rows = matched.filter(
    (j) => !p.get("posted") || j.published_at && Date.parse(j.published_at) >= now.getTime() - Number(p.get("posted")) * 864e5 && Date.parse(j.published_at) <= now.getTime()
  );
  rows.sort(
    (a, b) => p.get("sort") === "company" ? searchKey(a.company_name).localeCompare(searchKey(b.company_name)) || a.title.localeCompare(b.title) : p.get("sort") === "posted" ? (b.published_at ?? "").localeCompare(a.published_at ?? "") || a.id.localeCompare(b.id) : b.last_checked_at.localeCompare(a.last_checked_at) || a.id.localeCompare(b.id)
  );
  return {
    rows: rows.slice(offset, offset + n).map(({ description, ...j }) => ({ ...j, description: null })),
    total: rows.length,
    postedCounts,
    remoteTotal: matched.filter((j) => j.work_mode === "Remote").length,
    ...metadata
  };
}
let memo, flight;
async function publicSnapshotFallback(url) {
  const location = process.env.CATALOGUE_FALLBACK_URL;
  if (!location) throw Error("NO_FALLBACK_CONFIGURED");
  const parsed = new URL(location);
  if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".private.blob.vercel-storage.com"))
    throw Error("PRIVATE_SNAPSHOT_REQUIRED");
  let data = (memo == null ? void 0 : memo.url) === location && Date.now() - memo.at < 6e4 ? memo.data : void 0;
  if (!data) {
    flight ?? (flight = (async () => {
      const result = await get(location, { access: "private" });
      if (!result || result.statusCode !== 200)
        throw Error("SNAPSHOT_UNAVAILABLE");
      const bytes = new Uint8Array(
        await new Response(result.stream).arrayBuffer()
      );
      if (bytes.length > 1e7) throw Error("SNAPSHOT_TOO_LARGE");
      const value = JSON.parse(
        gunzipSync(bytes, { maxOutputLength: 5e7 }).toString("utf8")
      );
      if (value.version !== 1 || !Array.isArray(value.jobs) || !Array.isArray(value.companies))
        throw Error("INVALID_SNAPSHOT");
      memo = { url: location, data: value, at: Date.now() };
      return value;
    })().finally(() => {
      flight = void 0;
    }));
    data = await flight;
  }
  return snapshotRead(data, url);
}
function publicCatalogueView(value, { alreadyPublic = false } = {}) {
  const scrubText = (s) => s.replace(/https?:\/\/[^\s<>"']+/gi, "").replace(/(?:mailto:)?[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "").replace(/href\s*=\s*["'][^"']*["']/gi, "");
  const walk = (v, key = "") => {
    if (v === null || v === void 0) return v;
    if (["application_url", "source_url", "sourceUrl", "careerUrl", "contact_email", "contact_source_url", "jobUrl", "url", "email"].includes(key)) return null;
    if (["careerUrls", "sourceUrls", "suppliedSources", "discovery_roots"].includes(key)) return [];
    if (key === "website") {
      try {
        const u = new URL(v);
        return /(?:^|\.)(?:jobs|careers|boards|job-boards|lever|greenhouse|ashbyhq|workable|recruitee)\./i.test(u.hostname) || /(?:lever\.co|greenhouse\.io|ashbyhq\.com|workable\.com|recruitee\.com)$/i.test(u.hostname) ? null : u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
      } catch {
        return null;
      }
    }
    if (typeof v === "string") return key === "logoUrl" || key === "company_logo_url" ? /^\/company-logos\//.test(v) ? v : null : scrubText(v);
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (typeof v === "object") {
      const out = {};
      for (const [k, x] of Object.entries(v)) out[k] = walk(x, k);
      if ("source_url" in v && "status" in v) out.has_verified_source = alreadyPublic && v.has_verified_source === true || typeof v.source_url === "string" && /^https:\/\//.test(v.source_url);
      if (Array.isArray(v.careerUrls)) out.hasCareerPortal = v.careerUrls.length > 0 || v.hasCareerPortal === true;
      return out;
    }
    return v;
  };
  return walk(value);
}
const unavailable = "The jobs and companies catalogue is temporarily unavailable. Please try again later.";
function createCatalogueProxy(options = {}) {
  const fetcher = options.fetcher ?? ((...args) => fetch(...args)), fallback = options.fallback ?? publicSnapshotFallback;
  const cache = new PublicCatalogueCache(8 * 1024 * 1024, 256);
  const flights = new PublicCatalogueFlights();
  let blockedUntil = 0;
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    const url = new URL(req.url ?? "/", "https://catalogue.local");
    if (req.method !== "GET") {
      res.statusCode = 405;
      res.setHeader("Allow", "GET");
      res.end(JSON.stringify({ error: "Method not allowed" }));
      return;
    }
    if (url.href.length > 2500 || !publicCatalogueCacheKey(url)) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: "Invalid public catalogue request" }));
      return;
    }
    const guarded = shortJobSearchResult(url);
    if (guarded) {
      res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=30");
      res.setHeader("X-Catalogue-Rows-Read", "0");
      res.end(JSON.stringify(guarded));
      return;
    }
    const send = (result, hit = false) => {
      res.setHeader(
        "X-Catalogue-Rows-Read",
        String(hit || result.reported ? 0 : result.rowsRead ?? "unknown")
      );
      res.setHeader(
        "X-Catalogue-Cache",
        result.fallback ? "FALLBACK" : hit ? "HIT" : "MISS"
      );
      result.reported = true;
      res.statusCode = result.status;
      const seconds = Math.floor((result.expires - Date.now()) / 1e3);
      if (result.status === 200 && seconds > 0)
        res.setHeader(
          "Vercel-CDN-Cache-Control",
          `public, s-maxage=${seconds}`
        );
      if (result.retryAfter) res.setHeader("Retry-After", result.retryAfter);
      res.end(result.text);
    };
    try {
      const upstream = new URL(process.env.VITE_PUBLIC_CATALOGUE_URL ?? "");
      if (upstream.protocol !== "https:" || !upstream.hostname.endsWith(".supabase.co") || upstream.pathname !== "/functions/v1/catalogue")
        throw Error("NOT_CONFIGURED");
      upstream.search = url.search;
      const key = publicCatalogueCacheKey(upstream);
      const hit = cache.getEntry(key);
      if (hit) {
        send({ ...hit, status: 200 }, true);
        return;
      }
      if (Date.now() < blockedUntil) {
        try {
          const text = JSON.stringify(await fallback(url));
          cache.set(key, text, 3e4);
          send({
            status: 200,
            text,
            expires: Date.now() + 3e4,
            fallback: true,
            rowsRead: 0
          });
          return;
        } catch {
        }
        send({
          status: 503,
          expires: 0,
          retryAfter: "300",
          text: JSON.stringify({
            code: "CATALOGUE_READS_BLOCKED",
            error: unavailable
          })
        });
        return;
      }
      const result = await flights.run(key, async () => {
        var _a, _b;
        const response = await fetcher(upstream, {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(2e4)
        });
        if (!response.ok) {
          let blocked = response.status === 429;
          try {
            blocked || (blocked = (await response.json()).code === "CATALOGUE_READS_BLOCKED");
          } catch {
          }
          if (blocked) blockedUntil = Date.now() + 3e4;
          return {
            status: response.status === 400 ? 400 : 503,
            rowsRead: Number(
              ((_a = response.headers) == null ? void 0 : _a.get("x-catalogue-rows-read")) ?? NaN
            ),
            expires: 0,
            ...blocked ? { retryAfter: "300" } : {},
            text: JSON.stringify({
              ...blocked ? { code: "CATALOGUE_READS_BLOCKED" } : {},
              error: response.status === 400 ? "Invalid catalogue request" : unavailable
            })
          };
        }
        const value = publicCatalogueView(await response.json(), {
          alreadyPublic: true
        });
        const text = JSON.stringify(value);
        const now = Date.now();
        const age = publicCatalogueCacheAge(
          url.searchParams.get("action") ?? "jobs",
          value,
          now
        );
        cache.set(key, text, age, now);
        return {
          status: 200,
          text,
          expires: now + age,
          rowsRead: Number(
            ((_b = response.headers) == null ? void 0 : _b.get("x-catalogue-rows-read")) ?? NaN
          )
        };
      });
      if (result.status >= 500) {
        try {
          const value = await fallback(url);
          const text = JSON.stringify(value);
          cache.set(key, text, 3e4);
          send({
            status: 200,
            text,
            expires: Date.now() + 3e4,
            fallback: true,
            rowsRead: result.rowsRead
          });
          return;
        } catch {
        }
      }
      send(result);
    } catch (error) {
      try {
        const text = JSON.stringify(await fallback(url));
        send({
          status: 200,
          text,
          expires: Date.now() + 3e4,
          fallback: true,
          rowsRead: 0
        });
        return;
      } catch {
      }
      send({
        status: 503,
        expires: 0,
        ...error instanceof CatalogueBusyError ? { retryAfter: "1" } : {},
        text: JSON.stringify({ error: unavailable })
      });
    }
  };
}
const catalogueProxy = createCatalogueProxy();
export {
  createCatalogueProxy,
  catalogueProxy as default
};
