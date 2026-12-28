var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key2, value) => key2 in obj ? __defProp(obj, key2, { enumerable: true, configurable: true, writable: true, value }) : obj[key2] = value;
var __publicField = (obj, key2, value) => __defNormalProp(obj, typeof key2 !== "symbol" ? key2 + "" : key2, value);
import { AsyncLocalStorage } from "node:async_hooks";
import { channel } from "node:diagnostics_channel";
import { get } from "@vercel/blob";
import { gunzipSync } from "node:zlib";
const scope = new AsyncLocalStorage();
for (const [name, key2] of [
  ["undici:client:beforeConnect", "connectStart"],
  ["undici:client:connected", "connected"],
  ["undici:request:bodySent", "sent"],
  ["undici:request:headers", "headers"]
])
  channel(name).subscribe(() => {
    const trace = scope.getStore();
    if (trace && trace[key2] === void 0)
      trace[key2] = performance.now() - trace.start;
  });
async function timedCatalogueFetch(fetcher, input, options) {
  const trace = { start: performance.now() };
  const response = await scope.run(trace, () => fetcher(input, options));
  const metrics = {
    origin_headers: performance.now() - trace.start
  };
  if (trace.connected !== void 0 && trace.connectStart !== void 0)
    metrics.origin_connect = trace.connected - trace.connectStart;
  if (trace.sent !== void 0) metrics.origin_send = trace.sent;
  if (trace.headers !== void 0 && trace.sent !== void 0)
    metrics.origin_wait = trace.headers - trace.sent;
  return { response, metrics };
}
const enc = new TextEncoder();
const b64 = (a) => btoa(String.fromCharCode(...a)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const unb64 = (s) => Uint8Array.from(
  atob(s.replace(/-/g, "+").replace(/_/g, "/")),
  (c) => c.charCodeAt(0)
);
async function queryHash(p) {
  const q = new URLSearchParams(p);
  for (const k of ["cursor", "offset", "limit"]) q.delete(k);
  for (const [k, v] of [...q]) if (!v.trim()) q.delete(k);
  q.sort();
  return b64(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", enc.encode(q.toString()))
    )
  );
}
async function keysetPage(ids, p, generation, secret) {
  const n = Number(p.get("limit") ?? 24), offset = Number(p.get("offset") ?? 0);
  if (!Number.isSafeInteger(n) || n < 1 || n > 24 || !Number.isSafeInteger(offset) || offset !== 0)
    throw Error("INVALID_QUERY");
  const q = await queryHash(p), key2 = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
  let after, page = 1;
  if (p.has("cursor")) {
    let c;
    try {
      const parts = p.get("cursor").split(".");
      if (parts.length !== 2 || !await crypto.subtle.verify(
        "HMAC",
        key2,
        unb64(parts[1]),
        enc.encode(parts[0])
      ))
        throw Error();
      c = JSON.parse(new TextDecoder().decode(unb64(parts[0])));
    } catch {
      throw Error("INVALID_QUERY");
    }
    if (c.g !== generation) throw Error("CURSOR_EXPIRED");
    if (c.q !== q || !Number.isInteger(c.p) || c.p < 2 || c.p > 20 || !ids.includes(c.a))
      throw Error("INVALID_QUERY");
    after = c.a;
    page = c.p;
  }
  const start = after === void 0 ? 0 : ids.indexOf(after) + 1, rows = ids.slice(start, start + n);
  let nextCursor = null;
  if (page < 20 && start + n < ids.length && rows.length) {
    const body = b64(
      enc.encode(
        JSON.stringify({ g: generation, q, p: page + 1, a: rows.at(-1) })
      )
    );
    nextCursor = body + "." + b64(
      new Uint8Array(await crypto.subtle.sign("HMAC", key2, enc.encode(body)))
    );
  }
  return { ids: rows, nextCursor, page, maxPages: 20 };
}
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
const key = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\bbangalore\b/g, "bengaluru").replace(/\bgurgaon\b/g, "gurugram").replace(/\s+/g, " ").trim();
const fallbackCursorSecret = crypto.randomUUID() + crypto.randomUUID();
async function snapshotRead(snapshot, url, now = /* @__PURE__ */ new Date()) {
  const p = url.searchParams, action = p.get("action") ?? "jobs", cutoff = new Date(now.getTime() - 72 * 36e5).toISOString();
  const metadata = { fallback: true, snapshotAt: snapshot.createdAt };
  const current = snapshot.jobs.filter(
    (j) => j.status === "OPEN" && j.source_enabled !== 0 && j.last_checked_at >= cutoff
  );
  const companies = snapshot.companies.filter(
    (c) => current.some((j) => j.company_id === c.id)
  );
  const offset = Number(p.get("offset") ?? 0);
  if (!Number.isSafeInteger(offset) || offset !== 0)
    throw Error("INVALID_QUERY");
  const paginate = async (rows2) => {
    try {
      return await keysetPage(
        rows2.map((r) => r.id),
        p,
        snapshot.createdAt,
        fallbackCursorSecret
      );
    } catch (e) {
      if (!p.has("cursor")) throw e;
      const first = new URLSearchParams(p);
      first.delete("cursor");
      return {
        ...await keysetPage(
          rows2.map((r) => r.id),
          first,
          snapshot.createdAt,
          fallbackCursorSecret
        ),
        cursorReset: true
      };
    }
  };
  const text = (k) => key(p.get(k) ?? "");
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
      company: companies.find(
        (c) => p.has("id") ? c.id === p.get("id") : c.profilePath === p.get("path")
      ) ?? null,
      ...metadata
    };
  if (action === "companies") {
    const q = text("query"), city = text("city"), industry = p.get("industry");
    const rows2 = companies.filter(
      (c) => (!q || key(c.name + " " + (c.industry ?? "")).includes(q)) && (!city || key((c.city ?? "") + " " + (c.country ?? "")).includes(city)) && (!industry || c.industry === industry) && (!p.get("added") || !!c.addedAt)
    );
    rows2.sort(
      (a, b) => p.get("sort") === "name" ? key(a.name).localeCompare(key(b.name)) : (b.addedAt ?? "").localeCompare(a.addedAt ?? "") || key(a.name).localeCompare(key(b.name))
    );
    const page2 = await paginate(rows2), selected2 = new Set(page2.ids);
    return {
      nextCursor: page2.nextCursor,
      rows: rows2.filter((r) => selected2.has(r.id)),
      total: rows2.length,
      ...metadata
    };
  }
  if (action === "counts") return { companies: companies.length, ...metadata };
  if (action === "company_facets")
    return {
      total: companies.length,
      added: companies.filter((c) => c.addedAt).length,
      industries: [
        ...new Set(companies.map((c) => c.industry).filter(Boolean))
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
      key(
        [j.title, j.company_name, j.location, ...j.skills ?? []].join(" ")
      )
    );
    return terms.every(
      (t) => hay.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(t))
    ) && (!text("company") || key(j.company_name).includes(text("company"))) && (!p.get("companyId") || j.company_id === p.get("companyId")) && (!p.get("exclude") || j.id !== p.get("exclude")) && (!text("location") || (text("location") === "india" ? key(j.location ?? "").split(/[^\p{L}\p{N}]+/u).includes("india") : key(j.location ?? "").includes(text("location")))) && (!p.get("workMode") || j.work_mode === p.get("workMode")) && (!p.get("experience") || (p.get("experience") === "internship" ? /intern/i.test(j.title + " " + j.employment_type) : j.accepts_freshers === 1));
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
    (a, b) => p.get("sort") === "company" ? key(a.company_name).localeCompare(key(b.company_name)) || a.title.localeCompare(b.title) : p.get("sort") === "posted" ? (b.published_at ?? "").localeCompare(a.published_at ?? "") || a.id.localeCompare(b.id) : b.last_checked_at.localeCompare(a.last_checked_at) || a.id.localeCompare(b.id)
  );
  const page = await paginate(rows), selected = new Set(page.ids);
  return {
    nextCursor: page.nextCursor,
    rows: rows.filter((r) => selected.has(r.id)).map(({ description, ...j }) => ({ ...j, description: null })),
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
    "cursor",
    "limit"
  ],
  job: ["id", "company", "role"],
  company: ["id", "path"],
  companies: [
    "query",
    "city",
    "industry",
    "added",
    "sort",
    "offset",
    "cursor",
    "limit"
  ],
  facets: [],
  company_facets: [],
  counts: []
};
function publicCatalogueCacheKey(url) {
  const action = url.searchParams.get("action") ?? "jobs", allowed = parameters[action];
  if (!allowed) return null;
  const seen = /* @__PURE__ */ new Set();
  for (const [key2] of url.searchParams) {
    if (seen.has(key2)) return null;
    seen.add(key2);
    if (key2 !== "action" && !allowed.includes(key2)) return null;
  }
  const params = new URLSearchParams(url.searchParams);
  if (params.get("offset") === "0") params.delete("offset");
  for (const key2 of ["query", "location", "company", "city"])
    if (params.has(key2))
      params.set(
        key2,
        params.get(key2).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\bbangalore\b/g, "bengaluru").replace(/\s+/g, " ").trim()
      );
  params.set("action", action);
  params.sort();
  return url.origin + url.pathname + "?" + params.toString();
}
function publicCatalogueCacheAge(action, value, now = Date.now()) {
  let age = ["facets", "company_facets", "counts", "companies"].includes(action) ? 432e5 : 432e5;
  const jobs = action === "job" ? [value == null ? void 0 : value.job] : action === "jobs" ? value == null ? void 0 : value.rows : [];
  for (const job of jobs ?? []) {
    if ((job == null ? void 0 : job.status) === "OPEN") {
      const checked = Date.parse(job.last_checked_at ?? "");
      if (!Number.isFinite(checked)) return 0;
      age = Math.min(age, checked + 72 * 36e5 - now);
    }
  }
  if (value == null ? void 0 : value.validUntil)
    age = Math.min(age, Date.parse(value.validUntil) - now);
  return Math.max(0, age);
}
class PublicCatalogueCache {
  constructor(maxBytes = 4 * 1024 * 1024, maxEntries = 48) {
    __publicField(this, "entries", /* @__PURE__ */ new Map());
    __publicField(this, "bytes", 0);
    this.maxBytes = maxBytes;
    this.maxEntries = maxEntries;
  }
  get(key2, now = Date.now()) {
    var _a;
    return ((_a = this.getEntry(key2, now)) == null ? void 0 : _a.text) ?? null;
  }
  getEntry(key2, now = Date.now()) {
    if (!key2) return null;
    const entry = this.entries.get(key2);
    if (!entry) return null;
    if (entry.expires <= now) {
      this.remove(key2);
      return null;
    }
    this.entries.delete(key2);
    this.entries.set(key2, entry);
    return { ...entry };
  }
  set(key2, text, age, now = Date.now()) {
    if (!key2 || age <= 0 || text.length * 2 > Math.min(3e6, this.maxBytes))
      return;
    this.remove(key2);
    while (this.entries.size && (this.entries.size >= this.maxEntries || this.bytes + text.length * 2 > this.maxBytes))
      this.remove(this.entries.keys().next().value);
    this.entries.set(key2, { text, expires: now + age });
    this.bytes += text.length * 2;
  }
  remove(key2) {
    const old = this.entries.get(key2);
    if (old) {
      this.bytes -= old.text.length * 2;
      this.entries.delete(key2);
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
  run(key2, load) {
    if (!key2) return Promise.resolve().then(load);
    const existing = this.pending.get(key2);
    if (existing) return existing;
    if (this.pending.size >= this.maxPending)
      return Promise.reject(new CatalogueBusyError());
    const task = Promise.resolve().then(load).finally(() => {
      this.pending.delete(key2);
    });
    this.pending.set(key2, task);
    return task;
  }
}
function publicCatalogueView(value, { alreadyPublic = false } = {}) {
  const scrubText = (s) => s.replace(/https?:\/\/[^\s<>"']+/gi, "").replace(/(?:mailto:)?[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "").replace(/href\s*=\s*["'][^"']*["']/gi, "");
  const walk = (v, key2 = "") => {
    if (v === null || v === void 0) return v;
    if (["application_url", "source_url", "sourceUrl", "careerUrl", "contact_email", "contact_source_url", "jobUrl", "url", "email"].includes(key2)) return null;
    if (["careerUrls", "sourceUrls", "suppliedSources", "discovery_roots"].includes(key2)) return [];
    if (key2 === "website") {
      try {
        const u = new URL(v);
        return /(?:^|\.)(?:jobs|careers|boards|job-boards|lever|greenhouse|ashbyhq|workable|recruitee)\./i.test(u.hostname) || /(?:lever\.co|greenhouse\.io|ashbyhq\.com|workable\.com|recruitee\.com)$/i.test(u.hostname) ? null : u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
      } catch {
        return null;
      }
    }
    if (typeof v === "string") return key2 === "logoUrl" || key2 === "company_logo_url" ? /^\/company-logos\//.test(v) ? v : null : scrubText(v);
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
    res.setHeader("Vercel-Cache-Tag", "careerradar-public-catalogue");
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
    const requestStarted = performance.now();
    let upstreamAttempted = false;
    const send = (result, hit = false) => {
      res.setHeader(
        "X-Catalogue-Rows-Read",
        String(
          hit || result.reported ? 0 : Number.isFinite(result.rowsRead) ? result.rowsRead : "unknown"
        )
      );
      if (result.statements !== void 0)
        res.setHeader(
          "X-Catalogue-Statements",
          String(hit || result.reported ? 0 : result.statements)
        );
      res.setHeader(
        "X-Catalogue-Cache",
        result.fallback ? "FALLBACK" : hit ? "HIT" : "MISS"
      );
      res.setHeader(
        "Server-Timing",
        `proxy;dur=${(performance.now() - requestStarted).toFixed(1)}${result.originMs === void 0 ? "" : `, origin;dur=${result.originMs.toFixed(1)}`}${result.originTiming ? ", " + result.originTiming : ""}`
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
      const key2 = publicCatalogueCacheKey(upstream);
      const hit = options.localCache ?? process.env.NODE_ENV === "test" ? cache.getEntry(key2) : null;
      if (hit) {
        send({ ...hit, status: 200 }, true);
        return;
      }
      if (Date.now() < blockedUntil) {
        try {
          const text = JSON.stringify(await fallback(url));
          cache.set(key2, text, 3e4);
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
      const result = await flights.run(key2, async () => {
        var _a, _b, _c, _d, _e;
        upstreamAttempted = true;
        const originStarted = performance.now();
        const originHeaders = {
          accept: "application/json"
        };
        const originSecret = (_a = process.env.CATALOGUE_ORIGIN_SECRET) == null ? void 0 : _a.trim();
        if (originSecret) {
          originHeaders["x-careerradar-origin-key"] = originSecret;
        }
        const { response, metrics: originMetrics } = await timedCatalogueFetch(
          fetcher,
          upstream,
          {
            headers: originHeaders,
            signal: AbortSignal.timeout(2e4)
          }
        );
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
              ((_b = response.headers) == null ? void 0 : _b.get("x-catalogue-rows-read")) ?? NaN
            ),
            expires: 0,
            ...blocked ? { retryAfter: "300" } : {},
            text: JSON.stringify({
              ...blocked ? { code: "CATALOGUE_READS_BLOCKED" } : {},
              error: response.status === 400 ? "Invalid catalogue request" : unavailable
            })
          };
        }
        const bodyStarted = performance.now();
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
        cache.set(key2, text, age, now);
        return {
          status: 200,
          text,
          originMs: performance.now() - originStarted,
          originTiming: (Object.entries({
            ...originMetrics,
            origin_body: performance.now() - bodyStarted
          }).map(([name, ms]) => `${name};dur=${ms.toFixed(1)}`).join(", ") + ", " + (((_c = response.headers) == null ? void 0 : _c.get("server-timing")) ?? "")).split(",").map((v) => v.trim()).filter((v) => /^[a-z0-9_]+;dur=\d+(?:\.\d+)?$/.test(v)).slice(0, 16).join(", "),
          expires: now + age,
          rowsRead: Number(
            ((_d = response.headers) == null ? void 0 : _d.get("x-catalogue-rows-read")) ?? NaN
          ),
          statements: Number(
            ((_e = response.headers) == null ? void 0 : _e.get("x-catalogue-statements")) ?? NaN
          )
        };
      });
      if (result.status >= 500) {
        try {
          const value = await fallback(url);
          const text = JSON.stringify(value);
          cache.set(key2, text, 3e4);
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
          rowsRead: upstreamAttempted ? void 0 : 0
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
