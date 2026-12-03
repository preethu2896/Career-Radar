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
    try {
      await purge();
      res.statusCode = 200;
      res.end('{"purged":true}');
    } catch {
      res.statusCode = 503;
      res.end('{"error":"Purge failed"}');
    }
  };
}
export default createCatalogueCachePurge();
