import { expect, it, vi } from "vitest";
import {
  prewarmCatalogue,
  CATALOGUE_PREWARM_QUERIES,
  cataloguePrewarmOrigin,
} from "../server/cataloguePrewarm.js";
import { createCatalogueCachePurge } from "../server/catalogueCachePurge.js";
it("warms the exact four frontend URLs and verifies CDN retention without credentials", async () => {
  const fetcher: any = vi.fn(async (url: string) => {
    const action = new URL(url).searchParams.get("action");
    return Response.json(
      ["jobs", "companies"].includes(action!)
        ? { rows: [], total: 0 }
        : { total: 0 },
      {
        headers: {
          "x-vercel-cache": fetcher.mock.calls.length <= 4 ? "MISS" : "HIT",
          "x-catalogue-rows-read": "2",
        },
      },
    );
  });
  const result = await prewarmCatalogue({
    origin: "https://public.example",
    fetcher,
  });
  expect(result.ready).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(8);
  expect(fetcher.mock.calls.slice(0, 4).map((c: any) => String(c[0]))).toEqual(
    CATALOGUE_PREWARM_QUERIES.map(
      (q) => "https://public.example/api/catalogue?" + q,
    ),
  );
  for (const [, options] of fetcher.mock.calls)
    expect(options.headers).toEqual({ accept: "application/json" });
});
it("refuses fallback, stale responses and missing CDN retention", async () => {
  for (const headers of [{ "x-catalogue-cache": "FALLBACK" }, {}]) {
    const fetcher: any = vi.fn(async () =>
      Response.json({ rows: [], total: 0 }, { headers }),
    );
    await expect(
      prewarmCatalogue({ origin: "https://public.example", fetcher }),
    ).rejects.toThrow(
      headers["x-catalogue-cache"] ? "LIVE_CATALOGUE" : "CDN_NOT_READY",
    );
    expect(fetcher.mock.calls.length).toBeLessThanOrEqual(6);
  }
  await expect(
    prewarmCatalogue({
      origin: "https://public.example",
      fetcher: async () =>
        Response.json({ rows: [], validUntil: "2020-01-01" }),
    }),
  ).rejects.toThrow("EXPIRED");
  expect(() =>
    cataloguePrewarmOrigin({
      CATALOGUE_PUBLIC_ORIGIN: "http://private.example",
    }),
  ).toThrow("HTTPS");
});
it("does not acknowledge purge when prewarm fails, so the durable outbox keeps its retry", async () => {
  vi.stubEnv("CATALOGUE_CACHE_PURGE_SECRET", "test-purge-secret");
  const steps: string[] = [],
    handler = createCatalogueCachePurge(
      async () => {
        steps.push("purge");
      },
      async () => {
        steps.push("prewarm");
        throw Error("not cached");
      },
    );
  const res: any = { setHeader: vi.fn(), end: vi.fn() };
  await handler(
    {
      method: "POST",
      headers: { authorization: "Bearer test-purge-secret" },
    } as any,
    res,
  );
  expect(steps).toEqual(["purge", "prewarm"]);
  expect(res.statusCode).toBe(503);
  vi.unstubAllEnvs();
});

it("survives one late invalidation and includes verification-miss reads", async () => {
  const fetcher: any = vi.fn(async (url: string) => {
    const action = new URL(url).searchParams.get("action");
    const n = fetcher.mock.calls.length;
    return Response.json(
      ["jobs", "companies"].includes(action!)
        ? { rows: [], total: 0 }
        : { total: 0 },
      {
        headers: {
          "x-vercel-cache": n <= 5 ? "MISS" : "HIT",
          "x-catalogue-rows-read": "2",
        },
      },
    );
  });
  const result = await prewarmCatalogue({
    origin: "https://public.example",
    fetcher,
  });
  expect(result.ready).toBe(true);
  expect(result.requests).toBe(9);
  expect(result.knownRowsRead).toBe(10);
  expect(result.measurementKnown).toBe(true);
  expect(fetcher.mock.calls.length).toBeLessThanOrEqual(12);
});
