var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);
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
  params.set("action", action);
  params.sort();
  return url.origin + url.pathname + "?" + params.toString();
}
function publicCatalogueCacheAge(action, value, now = Date.now()) {
  let age = ["facets", "company_facets", "counts", "companies"].includes(action) ? 3e5 : 3e4;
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
function createCatalogueProxy() {
  const cache = new PublicCatalogueCache();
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
      res.end(JSON.stringify(guarded));
      return;
    }
    const send = (result) => {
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
        send({ ...hit, status: 200 });
        return;
      }
      if (Date.now() < blockedUntil) {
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
        const response = await fetch(upstream, {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(2e4)
        });
        if (!response.ok) {
          let blocked = false;
          try {
            blocked = (await response.json()).code === "CATALOGUE_READS_BLOCKED";
          } catch {
          }
          if (blocked) blockedUntil = Date.now() + 3e4;
          return {
            status: response.status === 400 ? 400 : 503,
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
        return { status: 200, text, expires: now + age };
      });
      send(result);
    } catch (error) {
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
