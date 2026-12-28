/**
 * Portable Request/Response public catalogue gateway core (Phase R4A).
 * Zero Node-only imports; runs identically in Cloudflare Workers, Deno, and Vercel Node.
 *
 * Enforces the full DBOPT-08 request flow:
 * 1. Early method + URL + canonical cache key validation
 * 2. Trusted client IP normalization (IPv4 / IPv4-mapped IPv6 / IPv6 /64)
 * 3. Blocked-client check BEFORE cache lookup or flight joining
 * 4. Usage circuit breaker check BEFORE cache hits
 * 5. Freshness-bounded cache lookup
 * 6. Request coalescing with failed-flight cleanup
 * 7. Origin-operation rate-limit reservation ONLY for new eligible origin fetches
 * 8. Server-to-server origin auth header (current/next secret contract)
 * 9. Sanitized public view (zero protected application URLs) + safe fallback
 */

import {
  BoundedOriginRateLimiter,
  ORIGIN_AUTH_HEADER,
  type CatalogueUsageCircuitBreaker,
} from "../supabase/functions/_shared/catalogueOriginSecurity.ts";
import {
  CatalogueBusyError,
  PublicCatalogueCache,
  PublicCatalogueFlights,
  publicCatalogueCacheAge,
  publicCatalogueCacheKey,
} from "../supabase/functions/_shared/catalogueResponseCache.ts";
import { shortJobSearchResult } from "../supabase/functions/_shared/catalogueSearch.ts";
import { publicCatalogueView } from "../supabase/functions/_shared/catalogueVisibility.ts";
import { FallbackV2Error } from "./catalogueFallbackV2.ts";

export type GatewayResult = {
  text: string;
  expires: number;
  status: number;
  retryAfter?: string;
  rowsRead?: number | undefined;
  reported?: boolean;
  fallback?: boolean;
  statements?: number;
};

export type GatewayEnv = {
  VITE_PUBLIC_CATALOGUE_URL?: string | undefined;
  CATALOGUE_ORIGIN_SECRET?: string | undefined;
  CATALOGUE_ORIGIN_SECRET_NEXT?: string | undefined;
};

export type GatewayDeps = {
  fetcher?: typeof fetch;
  fallback?: (url: URL) => Promise<any>;
  rateLimiter?: BoundedOriginRateLimiter;
  usageBreaker?: CatalogueUsageCircuitBreaker;
  cache?: PublicCatalogueCache;
  flights?: PublicCatalogueFlights<GatewayResult>;
  localCache?: boolean;
  requireOriginSecret?: boolean;
  requireUsageEvidence?: boolean;
  fallbackCdnCache?: boolean;
  now?: () => number;
};

const UNAVAILABLE_MSG =
  "The jobs and companies catalogue is temporarily unavailable. Please try again later.";

function jsonResponse(
  body: string,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });
}

export function createCatalogueGateway(deps: GatewayDeps = {}) {
  const fetcher = deps.fetcher ?? fetch;
  const cache = deps.cache ?? new PublicCatalogueCache(8 * 1024 * 1024, 256);
  const fallbackCache = new PublicCatalogueCache(2 * 1024 * 1024, 64);
  const flights = deps.flights ?? new PublicCatalogueFlights<GatewayResult>();
  const rateLimiter = deps.rateLimiter ?? new BoundedOriginRateLimiter();
  const nowFn = deps.now ?? (() => Date.now());
  let blockedUntil = 0;

  async function serveFallback(url: URL, key: string | null): Promise<Response | null> {
    if (!deps.fallback) return null;
    const now = nowFn();
    if (deps.localCache !== false) {
      const fbHit = fallbackCache.getEntry(key, now);
      if (fbHit) {
        const seconds = Math.max(0, Math.floor((fbHit.expires - now) / 1000));
        return jsonResponse(fbHit.text, 200, {
          "x-catalogue-cache": "FALLBACK",
          "x-catalogue-fallback": "sharded-v2",
          "x-catalogue-rows-read": "0",
          ...(deps.fallbackCdnCache !== false && seconds > 0
            ? { "cdn-cache-control": `public, s-maxage=${seconds}` }
            : {}),
        });
      }
    }
    try {
      const raw = await deps.fallback(url);
      const sanitized = publicCatalogueView(raw, { alreadyPublic: true });
      const text = JSON.stringify(sanitized);
      const age = Math.min(
        30_000,
        publicCatalogueCacheAge(url.searchParams.get("action") ?? "jobs", sanitized, now),
      );
      if (deps.localCache !== false && age > 0) {
        fallbackCache.set(key, text, age, now);
      }
      const seconds = Math.max(0, Math.floor(age / 1000));
      return jsonResponse(text, 200, {
        "x-catalogue-cache": "FALLBACK",
        "x-catalogue-fallback": "sharded-v2",
        "x-catalogue-rows-read": "0",
        ...(deps.fallbackCdnCache !== false && seconds > 0
          ? { "cdn-cache-control": `public, s-maxage=${seconds}` }
          : {}),
      });
    } catch (err) {
      if (err instanceof FallbackV2Error && err.code === "EMERGENCY_FALLBACK_LIMITED") {
        return jsonResponse(
          JSON.stringify({
            code: "EMERGENCY_FALLBACK_LIMITED",
            error: err.message,
          }),
          503,
          {
            "x-catalogue-cache": "FALLBACK_LIMITED",
            "retry-after": String(err.retryAfter ?? 300),
          },
        );
      }
      return null;
    }
  }

  return async function handleCatalogueRequest(
    request: Request,
    env: GatewayEnv,
    clientIp?: string | null,
  ): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "GET") {
      return jsonResponse(
        JSON.stringify({ error: "Method not allowed" }),
        405,
        { allow: "GET" },
      );
    }
    const cacheKey = publicCatalogueCacheKey(url);
    if (url.href.length > 2500 || !cacheKey) {
      return jsonResponse(
        JSON.stringify({ error: "Invalid public catalogue request" }),
        400,
      );
    }
    const guarded = shortJobSearchResult(url);
    if (guarded) {
      return jsonResponse(JSON.stringify(guarded), 200, {
        "x-catalogue-rows-read": "0",
        "x-catalogue-cache": "GUARD",
      });
    }

    const now = nowFn();
    // Step 3: Blocked-client check BEFORE cache lookup OR joining an existing flight.
    const peek = rateLimiter.check(clientIp, now, false);
    if (!peek.allowed) {
      return jsonResponse(
        JSON.stringify({
          code:
            peek.reason === "CAPACITY_EXHAUSTED"
              ? "CATALOGUE_BUSY"
              : "RATE_LIMITED",
          error: "Too many catalogue requests. Please retry shortly.",
        }),
        peek.reason === "CAPACITY_EXHAUSTED" ? 503 : 429,
        { "retry-after": String(peek.retryAfterSeconds) },
      );
    }

    // Step 4: Usage circuit breaker checked BEFORE cache hits so closed/stale/ceiling
    // states cannot be bypassed through cached entries.
    if (deps.usageBreaker) {
      const circuit = await deps.usageBreaker.check();
      if (!circuit.allowed) {
        return jsonResponse(
          JSON.stringify({
            code: "CATALOGUE_READS_BLOCKED",
            error: UNAVAILABLE_MSG,
          }),
          503,
          { "retry-after": "300" },
        );
      }
    } else if (deps.requireUsageEvidence) {
      return jsonResponse(
        JSON.stringify({
          code: "CATALOGUE_READS_BLOCKED",
          error: UNAVAILABLE_MSG,
        }),
        503,
        { "retry-after": "300" },
      );
    }

    const upstreamRaw = env.VITE_PUBLIC_CATALOGUE_URL?.trim() ?? "";
    const originSecret = env.CATALOGUE_ORIGIN_SECRET?.trim() ?? "";
    if (!upstreamRaw || (deps.requireOriginSecret && !originSecret)) {
      return jsonResponse(
        JSON.stringify({ error: "Catalogue gateway not configured" }),
        503,
      );
    }

    let upstream: URL;
    try {
      upstream = new URL(upstreamRaw);
      if (
        upstream.protocol !== "https:" ||
        !upstream.hostname.endsWith(".supabase.co") ||
        upstream.pathname !== "/functions/v1/catalogue"
      ) {
        throw Error("INVALID_UPSTREAM");
      }
    } catch {
      return jsonResponse(
        JSON.stringify({ error: "Catalogue gateway not configured" }),
        503,
      );
    }
    upstream.search = url.search;
    const key = publicCatalogueCacheKey(upstream);

    // Step 5: Freshness-bounded cache lookup (after blocked-client & circuit breaker).
    if (deps.localCache !== false) {
      const hit = cache.getEntry(key, now);
      if (hit) {
        const seconds = Math.max(0, Math.floor((hit.expires - now) / 1000));
        return jsonResponse(hit.text, 200, {
          "x-catalogue-cache": "HIT",
          "x-catalogue-rows-read": "0",
          ...(seconds > 0
            ? { "cdn-cache-control": `public, s-maxage=${seconds}` }
            : {}),
        });
      }
    }

    // Check upstream provider block window; attempt sanitized fallback if available.
    if (now < blockedUntil) {
      const fbRes = await serveFallback(url, key);
      if (fbRes) return fbRes;
      return jsonResponse(
        JSON.stringify({
          code: "CATALOGUE_READS_BLOCKED",
          error: UNAVAILABLE_MSG,
        }),
        503,
        { "retry-after": "300" },
      );
    }

    // Step 6 & 7: Request coalescing; charge origin limiter ONLY for new eligible origin op.
    let originReserved = false;
    try {
      const result = await flights.run(key, async () => {
        const consume = rateLimiter.check(clientIp, nowFn(), true);
        if (!consume.allowed) {
          throw Object.assign(Error(consume.reason ?? "RATE_LIMITED"), {
            status: consume.reason === "CAPACITY_EXHAUSTED" ? 503 : 429,
            retryAfter: String(consume.retryAfterSeconds),
          });
        }
        originReserved = true;
        const headers: Record<string, string> = { accept: "application/json" };
        if (originSecret) headers[ORIGIN_AUTH_HEADER] = originSecret;

        const response = await fetcher(upstream, {
          headers,
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) {
          let isBlocked = response.status === 429;
          if (!isBlocked) {
            try {
              isBlocked =
                ((await response.clone?.().json?.()) ?? (await response.json?.()))?.code ===
                "CATALOGUE_READS_BLOCKED";
            } catch {}
          }
          if (isBlocked) blockedUntil = nowFn() + 30_000;
          return {
            status: response.status === 400 ? 400 : response.status === 401 ? 401 : 503,
            expires: 0,
            rowsRead: Number(response.headers?.get("x-catalogue-rows-read") ?? NaN),
            ...(isBlocked ? { retryAfter: "300" } : {}),
            text: JSON.stringify({
              ...(isBlocked ? { code: "CATALOGUE_READS_BLOCKED" } : {}),
              error:
                response.status === 400
                  ? "Invalid catalogue request"
                  : response.status === 401
                    ? "Unauthorized catalogue origin request"
                    : UNAVAILABLE_MSG,
            }),
          };
        }
        const value = publicCatalogueView(await response.json(), {
          alreadyPublic: true,
        });
        const text = JSON.stringify(value);
        const doneAt = nowFn();
        const age = publicCatalogueCacheAge(
          url.searchParams.get("action") ?? "jobs",
          value,
          doneAt,
        );
        if (deps.localCache !== false && age > 0) {
          cache.set(key, text, age, doneAt);
        }
        return {
          status: 200,
          text,
          expires: doneAt + age,
          rowsRead: Number(response.headers?.get("x-catalogue-rows-read") ?? NaN),
          statements: Number(
            response.headers?.get("x-catalogue-statements") ?? NaN,
          ),
        };
      });

      if (result.status >= 500) {
        const fbRes = await serveFallback(url, key);
        if (fbRes) return fbRes;
      }

      const seconds = Math.max(0, Math.floor((result.expires - nowFn()) / 1000));
      return jsonResponse(result.text, result.status, {
        "x-catalogue-cache": "MISS",
        "x-catalogue-rows-read": Number.isFinite(result.rowsRead)
          ? String(result.rowsRead)
          : "unknown",
        ...(result.retryAfter ? { "retry-after": result.retryAfter } : {}),
        ...(result.status === 200 && seconds > 0
          ? { "cdn-cache-control": `public, s-maxage=${seconds}` }
          : {}),
      });
    } catch (error: any) {
      if (error instanceof CatalogueBusyError) {
        return jsonResponse(
          JSON.stringify({ error: "Catalogue busy. Please retry shortly." }),
          503,
          { "retry-after": "1" },
        );
      }
      if (error?.status === 429 || error?.status === 503) {
        return jsonResponse(
          JSON.stringify({ error: "Too many catalogue requests." }),
          error.status,
          error.retryAfter ? { "retry-after": error.retryAfter } : {},
        );
      }
      if (!originReserved && deps.fallback) {
        // Attempt fallback only when safe.
      }
      const fbRes = await serveFallback(url, key);
      if (fbRes) return fbRes;
      return jsonResponse(
        JSON.stringify({ error: UNAVAILABLE_MSG }),
        503,
      );
    }
  };
}
