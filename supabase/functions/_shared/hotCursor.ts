const enc = new TextEncoder();
const b64 = (a: Uint8Array) =>
  btoa(String.fromCharCode(...a))
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
const unb64 = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
    c.charCodeAt(0),
  );
async function queryHash(p: URLSearchParams) {
  const q = new URLSearchParams(p);
  for (const k of ["cursor", "offset", "limit"]) q.delete(k);
  for (const [k, v] of [...q]) if (!v.trim()) q.delete(k);
  q.sort();
  return b64(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", enc.encode(q.toString())),
    ),
  );
}
export async function keysetPage<T extends string | number>(
  ids: T[],
  p: URLSearchParams,
  generation: string,
  secret: string,
) {
  const n = Number(p.get("limit") ?? 24),
    offset = Number(p.get("offset") ?? 0);
  if (
    !Number.isSafeInteger(n) ||
    n < 1 ||
    n > 24 ||
    !Number.isSafeInteger(offset) ||
    offset !== 0
  )
    throw Error("INVALID_QUERY");
  const q = await queryHash(p),
    key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
  let after: T | undefined,
    page = 1;
  if (p.has("cursor")) {
    let c: any;
    try {
      const parts = p.get("cursor")!.split(".");
      if (
        parts.length !== 2 ||
        !(await crypto.subtle.verify(
          "HMAC",
          key,
          unb64(parts[1]!),
          enc.encode(parts[0]),
        ))
      )
        throw Error();
      c = JSON.parse(new TextDecoder().decode(unb64(parts[0]!)));
    } catch {
      throw Error("INVALID_QUERY");
    }
    if (c.g !== generation) throw Error("CURSOR_EXPIRED");
    if (
      c.q !== q ||
      !Number.isInteger(c.p) ||
      c.p < 2 ||
      c.p > 20 ||
      !ids.includes(c.a)
    )
      throw Error("INVALID_QUERY");
    after = c.a;
    page = c.p;
  }
  const start = after === undefined ? 0 : ids.indexOf(after) + 1,
    rows = ids.slice(start, start + n);
  let nextCursor: string | null = null;
  if (page < 20 && start + n < ids.length && rows.length) {
    const body = b64(
      enc.encode(
        JSON.stringify({ g: generation, q, p: page + 1, a: rows.at(-1) }),
      ),
    );
    nextCursor =
      body +
      "." +
      b64(
        new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(body))),
      );
  }
  return { ids: rows, nextCursor, page, maxPages: 20 };
}
