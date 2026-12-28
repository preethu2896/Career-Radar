import type { IncomingMessage, ServerResponse } from "node:http";
import { publicSnapshotFallback } from "./catalogueFallback.ts";
import {
  createCatalogueGateway,
  type GatewayDeps,
} from "./catalogueGatewayCore.ts";

/**
 * Thin Vercel Node adapter delegating all validation, rate limiting, usage
 * circuit breaker checks, caching, coalescing, origin authentication,
 * sanitization, and fallback handling to the shared portable gateway core
 * (`server/catalogueGatewayCore.ts`).
 *
 * Eliminates security-rule divergence between Cloudflare Workers and Vercel.
 */
export function createCatalogueProxy(
  options: {
    fetcher?: typeof fetch;
    localCache?: boolean;
    fallback?: (url: URL) => Promise<any>;
    rateLimiter?: GatewayDeps["rateLimiter"];
    usageBreaker?: GatewayDeps["usageBreaker"];
    requireOriginSecret?: boolean;
    requireUsageEvidence?: boolean;
  } = {},
) {
  const gatewayDeps: GatewayDeps = {
    fetcher:
      options.fetcher ??
      ((...args: Parameters<typeof fetch>) => fetch(...args)),
    fallback: options.fallback ?? publicSnapshotFallback,
  };
  if (options.localCache !== undefined) gatewayDeps.localCache = options.localCache;
  if (options.rateLimiter) gatewayDeps.rateLimiter = options.rateLimiter;
  if (options.usageBreaker) gatewayDeps.usageBreaker = options.usageBreaker;
  if (options.requireOriginSecret !== undefined) {
    gatewayDeps.requireOriginSecret = options.requireOriginSecret;
  }
  gatewayDeps.requireUsageEvidence =
    options.requireUsageEvidence ??
    (process.env.VERCEL_ENV === "production" ||
      process.env.VERCEL_ENV === "preview" ||
      process.env.CAREERRADAR_REQUIRE_USAGE_EVIDENCE === "true");

  const handle = createCatalogueGateway(gatewayDeps);

  return async function handler(req: IncomingMessage, res: ServerResponse) {
    const requestStarted = performance.now();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Vercel-Cache-Tag", "careerradar-public-catalogue");

    const url = new URL(req.url ?? "/", "https://catalogue.local");
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers ?? {})) {
      if (typeof v === "string") headers.set(k, v);
      else if (Array.isArray(v) && v.length > 0) headers.set(k, v[0]!);
    }

    const request = new Request(url.toString(), {
      method: req.method ?? "GET",
      headers,
    });

    const clientIp =
      headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ??
      req.socket?.remoteAddress ??
      null;

    const response = await handle(
      request,
      {
        VITE_PUBLIC_CATALOGUE_URL: process.env.VITE_PUBLIC_CATALOGUE_URL,
        CATALOGUE_ORIGIN_SECRET: process.env.CATALOGUE_ORIGIN_SECRET,
        CATALOGUE_ORIGIN_SECRET_NEXT: process.env.CATALOGUE_ORIGIN_SECRET_NEXT,
      },
      clientIp,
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
      `proxy;dur=${(performance.now() - requestStarted).toFixed(1)}`,
    );

    res.statusCode = response.status;
    res.end(await response.text());
  };
}

export default createCatalogueProxy();
