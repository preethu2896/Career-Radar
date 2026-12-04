import { prewarmCatalogue, CataloguePrewarmError } from "./cataloguePrewarm.ts";
import { dangerouslyDeleteByTag } from "@vercel/functions";
import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
export const CATALOGUE_CACHE_TAG = "careerradar-public-catalogue";
export function createCatalogueCachePurge(
  purge: () => Promise<void> = async () => {
    if (
      !(globalThis as any)[Symbol.for("@vercel/request-context")]?.get?.()
        ?.purge
    )
      throw Error("PURGE_RUNTIME_UNAVAILABLE");
    await dangerouslyDeleteByTag(CATALOGUE_CACHE_TAG);
  },
  prewarm: () => Promise<unknown> = () => prewarmCatalogue(),
) {
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    const secret = process.env.CATALOGUE_CACHE_PURGE_SECRET,
      provided = String(req.headers.authorization ?? "").replace(
        /^Bearer /,
        "",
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
    const a = Buffer.from(secret),
      b = Buffer.from(provided);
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
      const code =
        error instanceof Error && /^PREWARM_[A-Z_]+$/.test(error.message)
          ? error.message
          : "PURGE_OR_PREWARM_FAILED";
      res.statusCode = 503;
      res.end(
        JSON.stringify({
          purged,
          prewarm:
            error instanceof CataloguePrewarmError
              ? error.details
              : { ready: false },
          code,
          error: "Purge or prewarm failed; retry remains required",
        }),
      );
    }
  };
}
export default createCatalogueCachePurge();
