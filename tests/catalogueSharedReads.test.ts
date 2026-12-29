import { afterEach, expect, it, vi } from "vitest";
import { createCatalogueProxy } from "../server/catalogueProxy.js";
import {
  PublicCatalogueFlights,
  CatalogueBusyError,
} from "../supabase/functions/_shared/catalogueResponseCache.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const response = () => ({
  statusCode: 200,
  headers: {} as Record<string, string>,
  body: "",
  setHeader(k: string, v: string) {
    this.headers[k] = v;
  },
  end(text: string) {
    this.body = text;
  },
});
const req = (query = "action=jobs") =>
  ({
    method: "GET",
    url: "/api/catalogue?" + query,
    headers: { authorization: "private", cookie: "private" },
  }) as any;
function fixture() {
  vi.stubEnv(
    "VITE_PUBLIC_CATALOGUE_URL",
    "https://shared.supabase.co/functions/v1/catalogue",
  );
  const fetcher = vi.fn(async (_url: unknown, _options?: any) => ({
    ok: true,
    json: async () => ({
      total: 1,
      rows: [
        {
          id: "one",
          status: "OPEN",
          last_checked_at: new Date().toISOString(),
          application_url: "https://private.example/apply",
          source_url: "https://private.example/job",
        },
      ],
    }),
  }));
  vi.stubGlobal("fetch", fetcher);
  return { handler: createCatalogueProxy({ requireUsageEvidence: false }), fetcher };
}
it("serves 1000 simultaneous identical visits with one upstream request, then reuses the sanitized result", async () => {
  const { handler, fetcher } = fixture();
  const responses = Array.from({ length: 1000 }, response);
  await Promise.all(
    responses.map((res, i) =>
      handler(
        req(i % 2 ? "query=python&action=jobs" : "action=jobs&query=python"),
        res as any,
      ),
    ),
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
  for (const res of responses) {
    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain("private.example");
    expect(JSON.parse(res.body).total).toBe(1);
  }
  await handler(req("action=jobs&query=python"), response() as any);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0]?.[1].headers).toEqual({
    accept: "application/json",
  });
});
it("expires local responses and sends only their remaining lifetime to the CDN", async () => {
  vi.useFakeTimers();
  const { handler, fetcher } = fixture();
  await handler(req(), response() as any);
  vi.advanceTimersByTime(10000);
  const hit = response();
  await handler(req(), hit as any);
  expect(hit.headers["Vercel-CDN-Cache-Control"]).toBe(
    "public, s-maxage=43190",
  );
  expect(fetcher).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(43191000);
  await handler(req(), response() as any);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("does not reuse a success for another search or retain ordinary upstream failures", async () => {
  const { handler, fetcher } = fixture();
  await handler(req("action=jobs&query=python"), response() as any);
  fetcher.mockResolvedValueOnce({
    ok: false,
    status: 503,
    json: async () => ({}),
  } as any);
  const failed = response();
  await handler(req("action=jobs&query=java"), failed as any);
  expect(failed.statusCode).toBe(503);
  expect(failed.headers["Vercel-CDN-Cache-Control"]).toBeUndefined();
  await handler(req("action=jobs&query=java"), response() as any);
  expect(fetcher).toHaveBeenCalledTimes(3);
});
it("backs off quota-blocked requests across different uncached searches", async () => {
  vi.useFakeTimers();
  const { handler, fetcher } = fixture();
  fetcher.mockResolvedValueOnce({
    ok: false,
    status: 503,
    json: async () => ({ code: "CATALOGUE_READS_BLOCKED" }),
  } as any);
  await handler(req(), response() as any);
  const blocked = response();
  await handler(req("action=companies"), blocked as any);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(blocked.statusCode).toBe(503);
  expect(blocked.headers["Retry-After"]).toBe("300");
  vi.advanceTimersByTime(30001);
  await handler(req(), response() as any);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("never serves an open job from cache beyond its verification deadline", async () => {
  vi.useFakeTimers();
  const { handler, fetcher } = fixture();
  fetcher.mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      rows: [
        {
          id: "one",
          status: "OPEN",
          last_checked_at: new Date(
            Date.now() - 72 * 3600000 + 2000,
          ).toISOString(),
        },
      ],
    }),
  } as any);
  await handler(req(), response() as any);
  vi.advanceTimersByTime(2001);
  await handler(req(), response() as any);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
it("bounds distinct pending work, shares a pending key, and releases failed slots", async () => {
  const flights = new PublicCatalogueFlights<number>(1);
  let fail!: (e: Error) => void;
  const first = flights.run(
    "one",
    () =>
      new Promise((_, reject) => {
        fail = reject;
      }),
  );
  expect(flights.run("one", async () => 999)).toBe(first);
  await expect(flights.run("two", async () => 2)).rejects.toBeInstanceOf(
    CatalogueBusyError,
  );
  fail(Error("temporary"));
  await expect(first).rejects.toThrow("temporary");
  await expect(flights.run("two", async () => 2)).resolves.toBe(2);
});
