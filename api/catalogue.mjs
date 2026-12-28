var __defProp = Object.defineProperty;
var __defNormalProp = (obj, key2, value) => key2 in obj ? __defProp(obj, key2, { enumerable: true, configurable: true, writable: true, value }) : obj[key2] = value;
var __publicField = (obj, key2, value) => __defNormalProp(obj, typeof key2 !== "symbol" ? key2 + "" : key2, value);
import { get } from "@vercel/blob";
import { gunzipSync } from "node:zlib";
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
const ORIGIN_AUTH_HEADER = "x-careerradar-origin-key";
const ORIGIN_RATE_LIMIT_PER_MIN = 120;
const ORIGIN_RATE_LIMIT_WINDOW_MS = 6e4;
const ORIGIN_RATE_LIMIT_MAX_BUCKETS = 2048;
new TextEncoder();
function expandIpv6(ip) {
  const lower = ip.toLowerCase();
  const parts = lower.split("::");
  if (parts.length > 2) return null;
  const left = parts[0] ? parts[0].split(":").filter(Boolean) : [];
  const right = parts.length === 2 && parts[1] ? parts[1].split(":").filter(Boolean) : [];
  const convertTail = (groups) => {
    const last = groups.at(-1);
    if (!last || !last.includes(".")) return groups;
    const octets = last.split(".");
    if (octets.length !== 4) return null;
    const nums = octets.map((o) => /^\d{1,3}$/.test(o) ? Number(o) : -1);
    if (nums.some((n) => n < 0 || n > 255)) return null;
    const h1 = ((nums[0] << 8 | nums[1]) >>> 0).toString(16);
    const h2 = ((nums[2] << 8 | nums[3]) >>> 0).toString(16);
    return [...groups.slice(0, -1), h1, h2];
  };
  const normRight = parts.length === 2 ? convertTail(right) : right;
  const normLeft = parts.length === 1 ? convertTail(left) : left;
  if (!normLeft || !normRight) return null;
  const missing = 8 - (normLeft.length + normRight.length);
  if (parts.length === 2 ? missing < 1 : missing !== 0) return null;
  const full = [
    ...normLeft,
    ...Array.from({ length: parts.length === 2 ? missing : 0 }, () => "0"),
    ...normRight
  ];
  if (full.length !== 8) return null;
  if (full.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return full.map((g) => g.padStart(4, "0"));
}
function normalizeClientIpBucket(rawIp) {
  if (!rawIp || typeof rawIp !== "string") return "unknown";
  const trimmed = rawIp.trim();
  if (!trimmed) return "unknown";
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(trimmed)) {
    const octets = trimmed.split(".").map(Number);
    if (octets.every((n) => n >= 0 && n <= 255)) return trimmed;
    return "unknown";
  }
  const groups = expandIpv6(trimmed);
  if (!groups) return "unknown";
  if (groups[0] === "0000" && groups[1] === "0000" && groups[2] === "0000" && groups[3] === "0000" && groups[4] === "0000" && groups[5] === "ffff") {
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    return `${hi >> 8 & 255}.${hi & 255}.${lo >> 8 & 255}.${lo & 255}`;
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
}
class BoundedOriginRateLimiter {
  constructor(limit = ORIGIN_RATE_LIMIT_PER_MIN, windowMs = ORIGIN_RATE_LIMIT_WINDOW_MS, maxBuckets = ORIGIN_RATE_LIMIT_MAX_BUCKETS) {
    __publicField(this, "buckets", /* @__PURE__ */ new Map());
    this.limit = limit;
    this.windowMs = windowMs;
    this.maxBuckets = maxBuckets;
  }
  get size() {
    return this.buckets.size;
  }
  pruneExpired(now) {
    for (const [key2, entry] of this.buckets.entries()) {
      if (now - entry.windowStart >= this.windowMs) {
        this.buckets.delete(key2);
      }
    }
  }
  check(rawIp, now = Date.now(), consume = true) {
    const bucket = normalizeClientIpBucket(rawIp);
    const existing = this.buckets.get(bucket);
    if (existing && now - existing.windowStart < this.windowMs) {
      if (existing.count >= this.limit) {
        return {
          allowed: false,
          bucket,
          remaining: 0,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((existing.windowStart + this.windowMs - now) / 1e3)
          ),
          reason: "RATE_LIMITED"
        };
      }
      if (consume) existing.count += 1;
      return {
        allowed: true,
        bucket,
        remaining: Math.max(0, this.limit - existing.count),
        retryAfterSeconds: 0
      };
    }
    if (this.buckets.size >= this.maxBuckets) {
      this.pruneExpired(now);
    }
    if (this.buckets.size >= this.maxBuckets && !this.buckets.has(bucket)) {
      return {
        allowed: false,
        bucket,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(this.windowMs / 1e3)),
        reason: "CAPACITY_EXHAUSTED"
      };
    }
    const nextCount = consume ? 1 : 0;
    this.buckets.set(bucket, { count: nextCount, windowStart: now });
    return {
      allowed: true,
      bucket,
      remaining: Math.max(0, this.limit - nextCount),
      retryAfterSeconds: 0
    };
  }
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
class FallbackV2Error extends Error {
  constructor(code, message, status = 503, retryAfter) {
    super(message);
    __publicField(this, "code");
    __publicField(this, "status");
    __publicField(this, "retryAfter");
    this.name = "FallbackV2Error";
    this.code = code;
    this.status = status;
    if (retryAfter !== void 0) this.retryAfter = retryAfter;
  }
}
new TextEncoder();
new TextDecoder("utf-8", { fatal: true });
const UNAVAILABLE_MSG = "The jobs and companies catalogue is temporarily unavailable. Please try again later.";
function jsonResponse(body, status, extraHeaders = {}) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      ...extraHeaders
    }
  });
}
function createCatalogueGateway(deps = {}) {
  const fetcher = deps.fetcher ?? fetch;
  const cache = deps.cache ?? new PublicCatalogueCache(8 * 1024 * 1024, 256);
  const fallbackCache = new PublicCatalogueCache(2 * 1024 * 1024, 64);
  const flights = deps.flights ?? new PublicCatalogueFlights();
  const rateLimiter = deps.rateLimiter ?? new BoundedOriginRateLimiter();
  const nowFn = deps.now ?? (() => Date.now());
  let blockedUntil = 0;
  async function serveFallback(url, key2) {
    if (!deps.fallback) return null;
    const now = nowFn();
    if (deps.localCache !== false) {
      const fbHit = fallbackCache.getEntry(key2, now);
      if (fbHit) {
        const seconds = Math.max(0, Math.floor((fbHit.expires - now) / 1e3));
        return jsonResponse(fbHit.text, 200, {
          "x-catalogue-cache": "FALLBACK",
          "x-catalogue-fallback": "sharded-v2",
          "x-catalogue-rows-read": "0",
          ...deps.fallbackCdnCache !== false && seconds > 0 ? { "cdn-cache-control": `public, s-maxage=${seconds}` } : {}
        });
      }
    }
    try {
      const raw = await deps.fallback(url);
      const sanitized = publicCatalogueView(raw, { alreadyPublic: true });
      const text = JSON.stringify(sanitized);
      const age = Math.min(
        3e4,
        publicCatalogueCacheAge(url.searchParams.get("action") ?? "jobs", sanitized, now)
      );
      if (deps.localCache !== false && age > 0) {
        fallbackCache.set(key2, text, age, now);
      }
      const seconds = Math.max(0, Math.floor(age / 1e3));
      return jsonResponse(text, 200, {
        "x-catalogue-cache": "FALLBACK",
        "x-catalogue-fallback": "sharded-v2",
        "x-catalogue-rows-read": "0",
        ...deps.fallbackCdnCache !== false && seconds > 0 ? { "cdn-cache-control": `public, s-maxage=${seconds}` } : {}
      });
    } catch (err) {
      if (err instanceof FallbackV2Error && err.code === "EMERGENCY_FALLBACK_LIMITED") {
        return jsonResponse(
          JSON.stringify({
            code: "EMERGENCY_FALLBACK_LIMITED",
            error: err.message
          }),
          503,
          {
            "x-catalogue-cache": "FALLBACK_LIMITED",
            "retry-after": String(err.retryAfter ?? 300)
          }
        );
      }
      return null;
    }
  }
  return async function handleCatalogueRequest(request, env, clientIp) {
    var _a, _b;
    const url = new URL(request.url);
    if (request.method !== "GET") {
      return jsonResponse(
        JSON.stringify({ error: "Method not allowed" }),
        405,
        { allow: "GET" }
      );
    }
    const cacheKey = publicCatalogueCacheKey(url);
    if (url.href.length > 2500 || !cacheKey) {
      return jsonResponse(
        JSON.stringify({ error: "Invalid public catalogue request" }),
        400
      );
    }
    const guarded = shortJobSearchResult(url);
    if (guarded) {
      return jsonResponse(JSON.stringify(guarded), 200, {
        "x-catalogue-rows-read": "0",
        "x-catalogue-cache": "GUARD"
      });
    }
    const now = nowFn();
    const peek = rateLimiter.check(clientIp, now, false);
    if (!peek.allowed) {
      return jsonResponse(
        JSON.stringify({
          code: peek.reason === "CAPACITY_EXHAUSTED" ? "CATALOGUE_BUSY" : "RATE_LIMITED",
          error: "Too many catalogue requests. Please retry shortly."
        }),
        peek.reason === "CAPACITY_EXHAUSTED" ? 503 : 429,
        { "retry-after": String(peek.retryAfterSeconds) }
      );
    }
    if (deps.usageBreaker) {
      const circuit = await deps.usageBreaker.check();
      if (!circuit.allowed) {
        return jsonResponse(
          JSON.stringify({
            code: "CATALOGUE_READS_BLOCKED",
            error: UNAVAILABLE_MSG
          }),
          503,
          { "retry-after": "300" }
        );
      }
    } else if (deps.requireUsageEvidence) {
      return jsonResponse(
        JSON.stringify({
          code: "CATALOGUE_READS_BLOCKED",
          error: UNAVAILABLE_MSG
        }),
        503,
        { "retry-after": "300" }
      );
    }
    const upstreamRaw = ((_a = env.VITE_PUBLIC_CATALOGUE_URL) == null ? void 0 : _a.trim()) ?? "";
    const originSecret = ((_b = env.CATALOGUE_ORIGIN_SECRET) == null ? void 0 : _b.trim()) ?? "";
    if (!upstreamRaw || deps.requireOriginSecret && !originSecret) {
      return jsonResponse(
        JSON.stringify({ error: "Catalogue gateway not configured" }),
        503
      );
    }
    let upstream;
    try {
      upstream = new URL(upstreamRaw);
      if (upstream.protocol !== "https:" || !upstream.hostname.endsWith(".supabase.co") || upstream.pathname !== "/functions/v1/catalogue") {
        throw Error("INVALID_UPSTREAM");
      }
    } catch {
      return jsonResponse(
        JSON.stringify({ error: "Catalogue gateway not configured" }),
        503
      );
    }
    upstream.search = url.search;
    const key2 = publicCatalogueCacheKey(upstream);
    if (deps.localCache !== false) {
      const hit = cache.getEntry(key2, now);
      if (hit) {
        const seconds = Math.max(0, Math.floor((hit.expires - now) / 1e3));
        return jsonResponse(hit.text, 200, {
          "x-catalogue-cache": "HIT",
          "x-catalogue-rows-read": "0",
          ...seconds > 0 ? { "cdn-cache-control": `public, s-maxage=${seconds}` } : {}
        });
      }
    }
    if (now < blockedUntil) {
      const fbRes = await serveFallback(url, key2);
      if (fbRes) return fbRes;
      return jsonResponse(
        JSON.stringify({
          code: "CATALOGUE_READS_BLOCKED",
          error: UNAVAILABLE_MSG
        }),
        503,
        { "retry-after": "300" }
      );
    }
    let originReserved = false;
    try {
      const result = await flights.run(key2, async () => {
        var _a2, _b2, _c, _d, _e, _f, _g, _h;
        const consume = rateLimiter.check(clientIp, nowFn(), true);
        if (!consume.allowed) {
          throw Object.assign(Error(consume.reason ?? "RATE_LIMITED"), {
            status: consume.reason === "CAPACITY_EXHAUSTED" ? 503 : 429,
            retryAfter: String(consume.retryAfterSeconds)
          });
        }
        originReserved = true;
        const headers = { accept: "application/json" };
        if (originSecret) headers[ORIGIN_AUTH_HEADER] = originSecret;
        const response = await fetcher(upstream, {
          headers,
          signal: AbortSignal.timeout(2e4)
        });
        if (!response.ok) {
          let isBlocked = response.status === 429;
          if (!isBlocked) {
            try {
              isBlocked = ((_e = await ((_c = (_a2 = response.clone) == null ? void 0 : (_b2 = _a2.call(response)).json) == null ? void 0 : _c.call(_b2)) ?? await ((_d = response.json) == null ? void 0 : _d.call(response))) == null ? void 0 : _e.code) === "CATALOGUE_READS_BLOCKED";
            } catch {
            }
          }
          if (isBlocked) blockedUntil = nowFn() + 3e4;
          return {
            status: response.status === 400 ? 400 : response.status === 401 ? 401 : 503,
            expires: 0,
            rowsRead: Number(((_f = response.headers) == null ? void 0 : _f.get("x-catalogue-rows-read")) ?? NaN),
            ...isBlocked ? { retryAfter: "300" } : {},
            text: JSON.stringify({
              ...isBlocked ? { code: "CATALOGUE_READS_BLOCKED" } : {},
              error: response.status === 400 ? "Invalid catalogue request" : response.status === 401 ? "Unauthorized catalogue origin request" : UNAVAILABLE_MSG
            })
          };
        }
        const value = publicCatalogueView(await response.json(), {
          alreadyPublic: true
        });
        const text = JSON.stringify(value);
        const doneAt = nowFn();
        const age = publicCatalogueCacheAge(
          url.searchParams.get("action") ?? "jobs",
          value,
          doneAt
        );
        if (deps.localCache !== false && age > 0) {
          cache.set(key2, text, age, doneAt);
        }
        return {
          status: 200,
          text,
          expires: doneAt + age,
          rowsRead: Number(((_g = response.headers) == null ? void 0 : _g.get("x-catalogue-rows-read")) ?? NaN),
          statements: Number(
            ((_h = response.headers) == null ? void 0 : _h.get("x-catalogue-statements")) ?? NaN
          )
        };
      });
      if (result.status >= 500) {
        const fbRes = await serveFallback(url, key2);
        if (fbRes) return fbRes;
      }
      const seconds = Math.max(0, Math.floor((result.expires - nowFn()) / 1e3));
      return jsonResponse(result.text, result.status, {
        "x-catalogue-cache": "MISS",
        "x-catalogue-rows-read": Number.isFinite(result.rowsRead) ? String(result.rowsRead) : "unknown",
        ...result.retryAfter ? { "retry-after": result.retryAfter } : {},
        ...result.status === 200 && seconds > 0 ? { "cdn-cache-control": `public, s-maxage=${seconds}` } : {}
      });
    } catch (error) {
      if (error instanceof CatalogueBusyError) {
        return jsonResponse(
          JSON.stringify({ error: "Catalogue busy. Please retry shortly." }),
          503,
          { "retry-after": "1" }
        );
      }
      if ((error == null ? void 0 : error.status) === 429 || (error == null ? void 0 : error.status) === 503) {
        return jsonResponse(
          JSON.stringify({ error: "Too many catalogue requests." }),
          error.status,
          error.retryAfter ? { "retry-after": error.retryAfter } : {}
        );
      }
      if (!originReserved && deps.fallback) ;
      const fbRes = await serveFallback(url, key2);
      if (fbRes) return fbRes;
      return jsonResponse(
        JSON.stringify({ error: UNAVAILABLE_MSG }),
        503
      );
    }
  };
}
function createCatalogueProxy(options = {}) {
  const gatewayDeps = {
    fetcher: options.fetcher ?? ((...args) => fetch(...args)),
    fallback: options.fallback ?? publicSnapshotFallback
  };
  if (options.localCache !== void 0) gatewayDeps.localCache = options.localCache;
  if (options.rateLimiter) gatewayDeps.rateLimiter = options.rateLimiter;
  if (options.usageBreaker) gatewayDeps.usageBreaker = options.usageBreaker;
  if (options.requireOriginSecret !== void 0) {
    gatewayDeps.requireOriginSecret = options.requireOriginSecret;
  }
  const handle = createCatalogueGateway(gatewayDeps);
  return async function handler(req, res) {
    var _a, _b, _c;
    const requestStarted = performance.now();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Vercel-Cache-Tag", "careerradar-public-catalogue");
    const url = new URL(req.url ?? "/", "https://catalogue.local");
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers ?? {})) {
      if (typeof v === "string") headers.set(k, v);
      else if (Array.isArray(v) && v.length > 0) headers.set(k, v[0]);
    }
    const request = new Request(url.toString(), {
      method: req.method ?? "GET",
      headers
    });
    const clientIp = ((_b = (_a = headers.get("x-vercel-forwarded-for")) == null ? void 0 : _a.split(",")[0]) == null ? void 0 : _b.trim()) ?? ((_c = req.socket) == null ? void 0 : _c.remoteAddress) ?? null;
    const response = await handle(
      request,
      {
        VITE_PUBLIC_CATALOGUE_URL: process.env.VITE_PUBLIC_CATALOGUE_URL,
        CATALOGUE_ORIGIN_SECRET: process.env.CATALOGUE_ORIGIN_SECRET,
        CATALOGUE_ORIGIN_SECRET_NEXT: process.env.CATALOGUE_ORIGIN_SECRET_NEXT
      },
      clientIp
    );
    const rowsRead = response.headers.get("x-catalogue-rows-read");
    if (rowsRead !== null) res.setHeader("X-Catalogue-Rows-Read", rowsRead);
    const cacheStatus = response.headers.get("x-catalogue-cache");
    if (cacheStatus !== null) res.setHeader("X-Catalogue-Cache", cacheStatus);
    const fallbackKind = response.headers.get("x-catalogue-fallback");
    if (fallbackKind !== null) res.setHeader("X-Catalogue-Fallback", fallbackKind);
    const retryAfter = response.headers.get("retry-after");
    if (retryAfter !== null) res.setHeader("Retry-After", retryAfter);
    const allow = response.headers.get("allow");
    if (allow !== null) res.setHeader("Allow", allow);
    const cdnControl = response.headers.get("cdn-cache-control");
    if (cdnControl !== null) {
      res.setHeader("Vercel-CDN-Cache-Control", cdnControl);
    }
    res.setHeader(
      "Server-Timing",
      `proxy;dur=${(performance.now() - requestStarted).toFixed(1)}`
    );
    res.statusCode = response.status;
    res.end(await response.text());
  };
}
const catalogueProxy = createCatalogueProxy();
export {
  createCatalogueProxy,
  catalogueProxy as default
};
