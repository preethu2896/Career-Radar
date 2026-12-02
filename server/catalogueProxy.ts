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
};
const unavailable =
  "The jobs and companies catalogue is temporarily unavailable. Please try again later.";

/** Only public catalogue responses enter these caches. No account credentials
 * are forwarded. Each process has bounded local reuse in addition to the CDN.
 */
export function createCatalogueProxy() {
  const cache = new PublicCatalogueCache();
  const flights = new PublicCatalogueFlights<PublicResult>();
  let blockedUntil = 0;
  return async function handler(req: IncomingMessage, res: ServerResponse) {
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
    const send = (result: PublicResult) => {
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
            error: unavailable,
          }),
        });
        return;
      }
      const result = await flights.run(key, async () => {
        const response = await fetch(upstream, {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(20000),
        });
        if (!response.ok) {
          let blocked = false;
          try {
            blocked =
              (await response.json()).code === "CATALOGUE_READS_BLOCKED";
          } catch {}
          if (blocked) blockedUntil = Date.now() + 30000;
          return {
            status: response.status === 400 ? 400 : 503,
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
        return { status: 200, text, expires: now + age };
      });
      send(result);
    } catch (error) {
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
