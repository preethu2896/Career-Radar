import { timedCatalogueFetch } from "./catalogueOriginTiming.ts";
import { publicSnapshotFallback } from "./catalogueFallback.ts";
import { shortJobSearchResult } from "../supabase/functions/_shared/catalogueSearch.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  PublicCatalogueCache,
  PublicCatalogueFlights,
  CatalogueBusyError,
  publicCatalogueCacheKey,
  publicCatalogueCacheAge,
} from "../supabase/functions/_shared/catalogueResponseCache.ts";
import { publicCatalogueView } from "../supabase/functions/_shared/catalogueVisibility.ts";

type PublicResult = {
  text: string;
  expires: number;
  status: number;
  retryAfter?: string;
  rowsRead?: number | undefined;
  reported?: boolean;
  fallback?: boolean;
  statements?: number;
  originMs?: number;
  originTiming?: string;
};
const unavailable =
  "The jobs and companies catalogue is temporarily unavailable. Please try again later.";

/** Only public catalogue responses enter these caches. No account credentials
 * are forwarded. Each process has bounded local reuse in addition to the CDN.
 */
export function createCatalogueProxy(
  options: {
    fetcher?: typeof fetch;
    localCache?: boolean;
    fallback?: (url: URL) => Promise<any>;
  } = {},
) {
  const fetcher =
      options.fetcher ??
      ((...args: Parameters<typeof fetch>) => fetch(...args)),
    fallback = options.fallback ?? publicSnapshotFallback;
  const cache = new PublicCatalogueCache(8 * 1024 * 1024, 256);
  const flights = new PublicCatalogueFlights<PublicResult>();
  let blockedUntil = 0;
  return async function handler(req: IncomingMessage, res: ServerResponse) {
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
    const send = (result: PublicResult, hit = false) => {
      res.setHeader(
        "X-Catalogue-Rows-Read",
        String(
          hit || result.reported
            ? 0
            : Number.isFinite(result.rowsRead)
              ? result.rowsRead
              : "unknown",
        ),
      );
      if (result.statements !== undefined)
        res.setHeader(
          "X-Catalogue-Statements",
          String(hit || result.reported ? 0 : result.statements),
        );
      res.setHeader(
        "X-Catalogue-Cache",
        result.fallback ? "FALLBACK" : hit ? "HIT" : "MISS",
      );
      res.setHeader(
        "Server-Timing",
        `proxy;dur=${(performance.now() - requestStarted).toFixed(1)}${result.originMs === undefined ? "" : `, origin;dur=${result.originMs.toFixed(1)}`}${result.originTiming ? ", " + result.originTiming : ""}`,
      );
      result.reported = true;
      res.statusCode = result.status;
      const seconds = Math.floor((result.expires - Date.now()) / 1000);
      // Reusing a local response must not reset its CDN lifetime.
      if (result.status === 200 && seconds > 0)
        res.setHeader(
          "Vercel-CDN-Cache-Control",
          `public, s-maxage=${seconds}`,
        );
      if (result.retryAfter) res.setHeader("Retry-After", result.retryAfter);
      res.end(result.text);
    };
    try {
      const upstream = new URL(process.env.VITE_PUBLIC_CATALOGUE_URL ?? "");
      if (
        upstream.protocol !== "https:" ||
        !upstream.hostname.endsWith(".supabase.co") ||
        upstream.pathname !== "/functions/v1/catalogue"
      )
        throw Error("NOT_CONFIGURED");
      upstream.search = url.search;
      const key = publicCatalogueCacheKey(upstream);
      const hit =
        (options.localCache ?? process.env.NODE_ENV === "test")
          ? cache.getEntry(key)
          : null;
      if (hit) {
        send({ ...hit, status: 200 }, true);
        return;
      }
      if (Date.now() < blockedUntil) {
        try {
          const text = JSON.stringify(await fallback(url));
          cache.set(key, text, 30000);
          send({
            status: 200,
            text,
            expires: Date.now() + 30000,
            fallback: true,
            rowsRead: 0,
          });
          return;
        } catch {}
        send({
          status: 503,
          expires: 0,
          retryAfter: "300",
          text: JSON.stringify({
            code: "CATALOGUE_READS_BLOCKED",
            error: unavailable,
          }),
        });
        return;
      }
      const result = await flights.run(key, async () => {
        upstreamAttempted = true;
        const originStarted = performance.now();
        const originHeaders: Record<string, string> = {
          accept: "application/json",
        };
        const originSecret = process.env.CATALOGUE_ORIGIN_SECRET?.trim();
        if (originSecret) {
          originHeaders["x-careerradar-origin-key"] = originSecret;
        }
        const { response, metrics: originMetrics } = await timedCatalogueFetch(
          fetcher,
          upstream,
          {
            headers: originHeaders,
            signal: AbortSignal.timeout(20000),
          },
        );
        if (!response.ok) {
          let blocked = response.status === 429;
          try {
            blocked ||=
              (await response.json()).code === "CATALOGUE_READS_BLOCKED";
          } catch {}
          if (blocked) blockedUntil = Date.now() + 30000;
          return {
            status: response.status === 400 ? 400 : 503,
            rowsRead: Number(
              response.headers?.get("x-catalogue-rows-read") ?? NaN,
            ),
            expires: 0,
            ...(blocked ? { retryAfter: "300" } : {}),
            text: JSON.stringify({
              ...(blocked ? { code: "CATALOGUE_READS_BLOCKED" } : {}),
              error:
                response.status === 400
                  ? "Invalid catalogue request"
                  : unavailable,
            }),
          };
        }
        const bodyStarted = performance.now();
        const value = publicCatalogueView(await response.json(), {
          alreadyPublic: true,
        });
        const text = JSON.stringify(value);
        const now = Date.now();
        const age = publicCatalogueCacheAge(
          url.searchParams.get("action") ?? "jobs",
          value,
          now,
        );
        cache.set(key, text, age, now);
        return {
          status: 200,
          text,
          originMs: performance.now() - originStarted,
          originTiming: (
            Object.entries({
              ...originMetrics,
              origin_body: performance.now() - bodyStarted,
            })
              .map(([name, ms]) => `${name};dur=${ms.toFixed(1)}`)
              .join(", ") +
            ", " +
            (response.headers?.get("server-timing") ?? "")
          )
            .split(",")
            .map((v) => v.trim())
            .filter((v) => /^[a-z0-9_]+;dur=\d+(?:\.\d+)?$/.test(v))
            .slice(0, 16)
            .join(", "),
          expires: now + age,
          rowsRead: Number(
            response.headers?.get("x-catalogue-rows-read") ?? NaN,
          ),
          statements: Number(
            response.headers?.get("x-catalogue-statements") ?? NaN,
          ),
        };
      });
      if (result.status >= 500) {
        try {
          const value = await fallback(url);
          const text = JSON.stringify(value);
          cache.set(key, text, 30000);
          send({
            status: 200,
            text,
            expires: Date.now() + 30000,
            fallback: true,
            rowsRead: result.rowsRead,
          });
          return;
        } catch {}
      }
      send(result);
    } catch (error) {
      try {
        const text = JSON.stringify(await fallback(url));
        send({
          status: 200,
          text,
          expires: Date.now() + 30000,
          fallback: true,
          rowsRead: upstreamAttempted ? undefined : 0,
        });
        return;
      } catch {}
      send({
        status: 503,
        expires: 0,
        ...(error instanceof CatalogueBusyError ? { retryAfter: "1" } : {}),
        text: JSON.stringify({ error: unavailable }),
      });
    }
  };
}
export default createCatalogueProxy();
