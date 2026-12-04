import { dangerouslyDeleteByTag } from "@vercel/functions";
import { timingSafeEqual } from "node:crypto";
class CataloguePrewarmError extends Error {
  constructor(code, details) {
    super(code);
    this.details = details;
  }
}
const DEFAULT_ORIGIN = "https://career-radar-eta.vercel.app";
const CATALOGUE_PREWARM_QUERIES = [
  "action=jobs&sort=checked&limit=24",
  "action=facets",
  "action=companies&sort=recent&limit=24",
  "action=company_facets"
];
function cataloguePrewarmOrigin(env = process.env) {
  const configured = env.CATALOGUE_PUBLIC_ORIGIN || env.CATALOGUE_CACHE_PURGE_URL || DEFAULT_ORIGIN;
  const url = new URL(configured);
  if (url.protocol !== "https:" || url.username || url.password)
    throw Error("PREWARM_HTTPS_ORIGIN_REQUIRED");
  return url.origin;
}
async function prewarmCatalogue(options = {}) {
  const origin = cataloguePrewarmOrigin({
    CATALOGUE_PUBLIC_ORIGIN: options.origin ?? cataloguePrewarmOrigin()
  });
  const fetcher = options.fetcher ?? fetch, now = options.now ?? performance.now.bind(performance);
  const started = now(), results = [];
  const verification = [];
  let requests = 0;
  const summary = (ready) => {
    let knownRowsRead = 0, measurementKnown = results.length + verification.length === requests;
    for (const r of [...results, ...verification]) {
      if (r.cache === "HIT") continue;
      const n = r.rowsReadHeader === null ? NaN : Number(r.rowsReadHeader);
      if (Number.isSafeInteger(n) && n >= 0) knownRowsRead += n;
      else measurementKnown = false;
    }
    return {
      ready,
      paths: results,
      verification,
      requests,
      maxRequests: 12,
      knownRowsRead,
      measurementKnown,
      ms: Math.round(now() - started)
    };
  };
  try {
    for (const query of CATALOGUE_PREWARM_QUERIES) {
      const url = origin + "/api/catalogue?" + query, at = now();
      requests++;
      const response = await fetcher(url, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(1e4)
      });
      if (!response.ok || response.headers.get("x-catalogue-cache") === "FALLBACK")
        throw Error("PREWARM_LIVE_CATALOGUE_REQUIRED");
      const value = await response.json();
      if (!value || typeof value !== "object" || value.availability === "HISTORICAL_NOT_LIVE_VERIFIED")
        throw Error("PREWARM_INVALID_PUBLIC_RESPONSE");
      const validUntil = value.validUntil ? Date.parse(value.validUntil) : Infinity;
      if (!Number.isFinite(validUntil) && value.validUntil || validUntil <= Date.now())
        throw Error("PREWARM_EXPIRED_PUBLIC_RESPONSE");
      const action = new URLSearchParams(query).get("action");
      if (["jobs", "companies"].includes(action) && !Array.isArray(value.rows))
        throw Error("PREWARM_INVALID_PUBLIC_RESPONSE");
      if (["facets", "company_facets"].includes(action) && !Number.isFinite(value.total))
        throw Error("PREWARM_INVALID_PUBLIC_RESPONSE");
      results.push({
        action,
        ms: Math.round(now() - at),
        cache: response.headers.get("x-vercel-cache"),
        rowsReadHeader: response.headers.get("x-catalogue-rows-read"),
        serverTiming: response.headers.get("server-timing")
      });
      if (now() - started > 4e4) throw Error("PREWARM_TIME_BUDGET_EXCEEDED");
    }
    for (const query of CATALOGUE_PREWARM_QUERIES) {
      let hit = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        const remaining = 45e3 - (now() - started);
        if (remaining <= 0) throw Error("PREWARM_TIME_BUDGET_EXCEEDED");
        const at = now();
        requests++;
        const response = await fetcher(origin + "/api/catalogue?" + query, {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(Math.max(1, Math.min(5e3, remaining)))
        });
        await response.arrayBuffer();
        verification.push({
          action: new URLSearchParams(query).get("action"),
          cache: response.headers.get("x-vercel-cache"),
          rowsReadHeader: response.headers.get("x-catalogue-rows-read"),
          ms: Math.round(now() - at)
        });
        if (!response.ok || response.headers.get("x-catalogue-cache") === "FALLBACK")
          throw Error("PREWARM_LIVE_CATALOGUE_REQUIRED");
        if (response.headers.get("x-vercel-cache") === "HIT") {
          hit = true;
          break;
        }
        if (attempt === 0) await new Promise((r) => setTimeout(r, 500));
      }
      if (!hit) throw Error("PREWARM_CDN_NOT_READY");
    }
    return summary(true);
  } catch (error) {
    throw new CataloguePrewarmError(
      error instanceof Error && /^PREWARM_[A-Z_]+$/.test(error.message) ? error.message : "PREWARM_REQUEST_FAILED",
      summary(false)
    );
  }
}
const CATALOGUE_CACHE_TAG = "careerradar-public-catalogue";
function createCatalogueCachePurge(purge = async () => {
  if (!globalThis[Symbol.for("@vercel/request-context")]?.get?.()?.purge)
    throw Error("PURGE_RUNTIME_UNAVAILABLE");
  await dangerouslyDeleteByTag(CATALOGUE_CACHE_TAG);
}, prewarm = () => prewarmCatalogue()) {
  return async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    const secret = process.env.CATALOGUE_CACHE_PURGE_SECRET, provided = String(req.headers.authorization ?? "").replace(
      /^Bearer /,
      ""
    );
    if (req.method !== "POST") {
      res.statusCode = 405;
      res.end("{}");
      return;
    }
    if (!secret) {
      res.statusCode = 503;
      res.end('{"error":"Purge not configured"}');
      return;
    }
    const a = Buffer.from(secret), b = Buffer.from(provided);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      res.statusCode = 401;
      res.end("{}");
      return;
    }
    let purged = false;
    try {
      await purge();
      purged = true;
      const warmed = await prewarm();
      res.statusCode = 200;
      res.end(JSON.stringify({ purged: true, prewarm: warmed }));
    } catch (error) {
      const code = error instanceof Error && /^PREWARM_[A-Z_]+$/.test(error.message) ? error.message : "PURGE_OR_PREWARM_FAILED";
      res.statusCode = 503;
      res.end(
        JSON.stringify({
          purged,
          prewarm: error instanceof CataloguePrewarmError ? error.details : { ready: false },
          code,
          error: "Purge or prewarm failed; retry remains required"
        })
      );
    }
  };
}
const catalogueCachePurge = createCatalogueCachePurge();
export {
  CATALOGUE_CACHE_TAG,
  createCatalogueCachePurge,
  catalogueCachePurge as default
};
