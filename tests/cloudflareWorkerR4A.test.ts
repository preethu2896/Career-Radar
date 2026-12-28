import { describe, expect, it, vi } from "vitest";
import {
  BoundedOriginRateLimiter,
  CatalogueUsageCircuitBreaker,
  ORIGIN_AUTH_HEADER,
} from "../supabase/functions/_shared/catalogueOriginSecurity.js";
import {
  createCloudflareWorker,
  type WorkerEnv,
} from "../server/cloudflareWorker.js";
import { createCatalogueProxy } from "../server/catalogueProxy.js";

const makeAssets = () => {
  const fetchMock = vi.fn(async (req: RequestInfo | URL) => {
    const url =
      req instanceof URL ? req : new URL(typeof req === "string" ? req : req.url);
    if (url.pathname === "/assets/app.js") {
      return new Response("console.log('ok')", {
        status: 200,
        headers: { "content-type": "application/javascript" },
      });
    }
    if (url.pathname === "/index.html") {
      return new Response("<!doctype html><html></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      });
    }
    return new Response("Not Found", { status: 404 });
  });
  return { fetch: fetchMock as typeof fetch };
};

const baseEnv = (overrides: Partial<WorkerEnv> = {}): WorkerEnv => ({
  ASSETS: makeAssets(),
  VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
  CATALOGUE_ORIGIN_SECRET: "synthetic-origin-secret",
  ...overrides,
});

describe("Phase R4A Cloudflare Worker routing & Static Assets", () => {
  it("routes static assets directly to ASSETS without running backend logic", async () => {
    const originFetch = vi.fn();
    const worker = createCloudflareWorker({
      gatewayDeps: { fetcher: originFetch },
    });
    const env = baseEnv();
    const res = await worker.fetch(
      new Request("https://careerradar.example/assets/app.js"),
      env,
    );
    expect(res.status).toBe(200);
    expect(originFetch).not.toHaveBeenCalled();
    expect(env.ASSETS.fetch).toHaveBeenCalledTimes(1);
  });

  it("uses SPA fallback for navigation routes and NEVER for unknown /api/* or /oauth/*", async () => {
    const worker = createCloudflareWorker();
    const env = baseEnv();

    const spa = await worker.fetch(
      new Request("https://careerradar.example/jobs/software-engineer", {
        headers: { accept: "text/html" },
      }),
      env,
    );
    expect(spa.status).toBe(200);
    expect(await spa.text()).toContain("<!doctype html>");

    const unknownApi = await worker.fetch(
      new Request("https://careerradar.example/api/nonexistent"),
      env,
    );
    expect(unknownApi.status).toBe(404);
    expect(unknownApi.headers.get("cache-control")).toBe("no-store");

    const unknownOauth = await worker.fetch(
      new Request("https://careerradar.example/oauth/unknown"),
      env,
    );
    expect(unknownOauth.status).toBe(404);
    expect(unknownOauth.headers.get("cache-control")).toBe("no-store");
  });

  it("routes /mcp, /.well-known/*, and /oauth/* to Worker-first assistant handler (503 when unbound)", async () => {
    const unbound = createCloudflareWorker();
    const resUnbound = await unbound.fetch(
      new Request("https://careerradar.example/mcp", { method: "POST" }),
      baseEnv(),
    );
    expect(resUnbound.status).toBe(503);
    expect(resUnbound.headers.get("cache-control")).toBe("no-store");

    const bound = createCloudflareWorker({
      routes: {
        assistant: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
      },
    });
    const resBound = await bound.fetch(
      new Request("https://careerradar.example/.well-known/oauth-protected-resource"),
      baseEnv(),
    );
    expect(resBound.status).toBe(200);
  });
});

describe("Phase R4A gateway security integration (origin auth, rate limit, breaker, coalescing)", () => {
  it("fails closed when required origin secret is missing and attaches header when configured", async () => {
    const originFetch = vi.fn().mockResolvedValue(
      Response.json(
        {
          rows: [
            {
              id: "j1",
              status: "OPEN",
              last_checked_at: new Date().toISOString(),
              application_url: "https://secret.example/apply",
            },
          ],
          total: 1,
        },
        { headers: { "x-catalogue-rows-read": "5" } },
      ),
    );
    const worker = createCloudflareWorker({
      gatewayDeps: { fetcher: originFetch, requireOriginSecret: true, requireUsageEvidence: false },
    });

    const missing = await worker.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs"),
      baseEnv({ CATALOGUE_ORIGIN_SECRET: "" }),
    );
    expect(missing.status).toBe(503);
    expect(originFetch).not.toHaveBeenCalled();

    const ok = await worker.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs", {
        headers: { "cf-connecting-ip": "2001:db8:abcd:0012::1" },
      }),
      baseEnv(),
    );
    expect(ok.status).toBe(200);
    const sentHeaders = originFetch.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(sentHeaders[ORIGIN_AUTH_HEADER]).toBe("synthetic-origin-secret");
    // Protected application URL MUST be redacted.
    const body = await ok.json();
    expect(body.rows[0].application_url).toBeNull();
  });

  it("checks blocked client BEFORE cache hit or joining an existing flight (uses cf-connecting-ip, not x-forwarded-for)", async () => {
    const originFetch = vi.fn().mockResolvedValue(
      Response.json({
        rows: [{ id: "j1", status: "OPEN", last_checked_at: new Date().toISOString() }],
        total: 1,
      }),
    );
    const limiter = new BoundedOriginRateLimiter(1, 60_000, 10);
    const worker = createCloudflareWorker({
      gatewayDeps: { fetcher: originFetch, rateLimiter: limiter, localCache: true, requireUsageEvidence: false },
    });
    const env = baseEnv();

    // First request populates cache and consumes the 1/min slot for 203.0.113.5.
    const r1 = await worker.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs", {
        headers: { "cf-connecting-ip": "203.0.113.5" },
      }),
      env,
    );
    expect(r1.status).toBe(200);

    // Same IP trying to spoof x-forwarded-for MUST still be blocked (429) even with warm cache.
    const r2 = await worker.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs", {
        headers: {
          "cf-connecting-ip": "203.0.113.5",
          "x-forwarded-for": "198.51.100.99",
        },
      }),
      env,
    );
    expect(r2.status).toBe(429);
    expect(originFetch).toHaveBeenCalledTimes(1);
  });

  it("enforces usage circuit breaker BEFORE cache hits (cannot bypass closed breaker with cached data)", async () => {
    let allow = true;
    const breaker = new CatalogueUsageCircuitBreaker(
      async () => {
        if (!allow) throw Error("CEILING_EXCEEDED");
        return {
          month: "2026-12",
          rowsRead: 1000,
          cap: 500_000_000,
          incomplete: false,
          partialEventCount: 0,
          partialEvents: [],
          truncated: false,
        };
      },
      { expectedMonth: () => "2026-12", refreshIntervalMs: 0, failureBackoffMs: 0 },
    );
    const originFetch = vi.fn().mockResolvedValue(
      Response.json({
        rows: [{ id: "j1", status: "OPEN", last_checked_at: new Date().toISOString() }],
        total: 1,
      }),
    );
    const worker = createCloudflareWorker({
      gatewayDeps: { fetcher: originFetch, usageBreaker: breaker, localCache: true },
    });
    const env = baseEnv();

    const first = await worker.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs"),
      env,
    );
    expect(first.status).toBe(200);

    // Now trip the breaker — cached entry MUST NOT be served!
    allow = false;
    const blocked = await worker.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs"),
      env,
    );
    expect(blocked.status).toBe(503);
    expect((await blocked.json()).code).toBe("CATALOGUE_READS_BLOCKED");
  });

  it("preserves sanitized fallback on origin outage and truthful 503 when no fallback exists", async () => {
    const failingFetch = vi.fn().mockRejectedValue(new Error("origin down"));
    const withFallback = createCloudflareWorker({
      gatewayDeps: {
        fetcher: failingFetch,
        requireUsageEvidence: false,
        fallback: async () => ({
          rows: [{ id: "snap-1", status: "OPEN", application_url: "https://secret.example" }],
          total: 1,
        }),
      },
    });
    const fbRes = await withFallback.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs"),
      baseEnv(),
    );
    expect(fbRes.status).toBe(200);
    expect(fbRes.headers.get("x-catalogue-cache")).toBe("FALLBACK");
    expect((await fbRes.json()).rows[0].application_url).toBeNull();

    const noFallback = createCloudflareWorker({
      gatewayDeps: { fetcher: failingFetch, requireUsageEvidence: false },
    });
    const downRes = await noFallback.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs"),
      baseEnv(),
    );
    expect(downRes.status).toBe(503);
  });

  it("keeps existing Vercel Node adapter compatible", () => {
    expect(typeof createCatalogueProxy).toBe("function");
  });
});
