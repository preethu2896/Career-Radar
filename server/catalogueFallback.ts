import { get } from "@vercel/blob";
import { gunzipSync } from "node:zlib";
import {
  snapshotRead,
  type PublicSnapshot,
} from "../supabase/functions/_shared/catalogueSnapshot.ts";
let memo: { url: string; data: PublicSnapshot; at: number } | undefined,
  flight: Promise<PublicSnapshot> | undefined;
export async function publicSnapshotFallback(url: URL): Promise<any> {
  const location = process.env.CATALOGUE_FALLBACK_URL;
  if (!location) throw Error("NO_FALLBACK_CONFIGURED");
  const parsed = new URL(location);
  if (
    parsed.protocol !== "https:" ||
    !parsed.hostname.endsWith(".private.blob.vercel-storage.com")
  )
    throw Error("PRIVATE_SNAPSHOT_REQUIRED");
  let data =
    memo?.url === location && Date.now() - memo.at < 60000
      ? memo.data
      : undefined;
  if (!data) {
    flight ??= (async () => {
      const result = await get(location, { access: "private" });
      if (!result || result.statusCode !== 200)
        throw Error("SNAPSHOT_UNAVAILABLE");
      const bytes = new Uint8Array(
        await new Response(result.stream as any).arrayBuffer(),
      );
      if (bytes.length > 10000000) throw Error("SNAPSHOT_TOO_LARGE");
      const value = JSON.parse(
        gunzipSync(bytes, { maxOutputLength: 50000000 }).toString("utf8"),
      );
      if (
        value.version !== 1 ||
        !Array.isArray(value.jobs) ||
        !Array.isArray(value.companies)
      )
        throw Error("INVALID_SNAPSHOT");
      memo = { url: location, data: value, at: Date.now() };
      return value;
    })().finally(() => {
      flight = undefined;
    });
    data = await flight;
  }
  return snapshotRead(data, url);
}
