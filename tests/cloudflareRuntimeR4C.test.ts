import { describe, expect, it, vi } from "vitest";
import {
  publishShardedFallbackV2,
  createInMemoryR2Bucket,
  type CloudflareR2BucketLike,
} from "../server/catalogueFallbackV2.ts";
import { createCloudflareWorker, type WorkerEnv } from "../server/cloudflareWorker.ts";
import { createCatalogueProxy } from "../server/catalogueProxy.ts";
import { CatalogueUsageCircuitBreaker } from "../supabase/functions/_shared/catalogueOriginSecurity.ts";
import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";

const TEST_CURSOR_SECRET = "r4c-synthetic-cursor-secret-0123456789abcdef";
const TEST_ORIGIN_SECRET = "r4c-synthetic-origin-secret-0123456789";
const TEST_OPS_SECRET = "r4c-synthetic-ops-secret-0123456789";
const BASE_NOW = Date.parse("2026-12-28T12:00:00.000Z");

const makeAssets = () => ({
  fetch: vi.fn(async () => new Response("Not Found", { status: 404 })) as typeof fetch,
});

function makeFixture() {
  const companies = [
    {
      id: "comp-1",
      name: "Acme Synthetic",
      profilePath: "/companies/acme-synthetic",
      logoUrl: "/company-logos/acme.png",
      city: "Bengaluru",
      country: "India",
      industry: "Software",
      website: "https://acme.example.com",
      careerUrls: ["https://boards.greenhouse.io/acme"],
      contact_email: "hidden@acme.example.com",
      addedAt: new Date(BASE_NOW - 3_600_000).toISOString(),
    },
  ];
  const jobs = Array.from({ length: 30 }, (_, i) => ({
    id: `job-${String(i).padStart(3, "0")}`,
    company_id: "comp-1",
    company_name: "Acme Synthetic",
    company_slug: "acme-synthetic",
    company_logo_url: "/company-logos/acme.png",
    role_slug: `engineer-${i}`,
    title: `Backend Engineer ${i}`,
    location: "Bengaluru, India",
    work_mode: "Remote",
    employment_type: "Full-time",
    accepts_freshers: 1,
    skills: ["TypeScript", "SQL"],
    status: "OPEN",
    source_enabled: 1,
    published_at: new Date(BASE_NOW - (i + 1) * 60_000).toISOString(),
    last_checked_at: new Date(BASE_NOW - 3_600_000).toISOString(),
    source_url: `https://boards.greenhouse.io/acme/jobs/${i}`,
    application_url: `https://private-apply.example.com/job/${i}`,
    description: `Synthetic description ${i}`,
  }));
  return { jobs, companies };
}

function makeNodeReqRes(url: string, method = "GET", headers: Record<string, string> = {}) {
  const req = Readable.from([]) as IncomingMessage;
  req.url = url;
  req.method = method;
  req.headers = headers;
  (req as any).socket = { remoteAddress: "203.0.113.55" };
  const resHeaders: Record<string, string> = {};
  let body = "";
  const res = {
    statusCode: 200,
    setHeader(k: string, v: string) {
      resHeaders[k.toLowerCase()] = String(v);
    },
    end(chunk?: any) {
      if (chunk) body += String(chunk);
    },
  } as unknown as ServerResponse;
  return { req, res, resHeaders, getBody: () => body };
}

describe("Phase R4C — Actual Cloudflare Worker R2, breaker, ops, and shared Vercel gateway", () => {
  it("wires CATALOGUE_ARCHIVE directly into Worker for sharded V2 fallback & rejects duplicate generations", async () => {
    const mem = createInMemoryR2Bucket();
    const fixture = makeFixture();
    await publishShardedFallbackV2({
      bucket: mem.bucket,
      generation: "gen-r4c-001",
      jobs: fixture.jobs,
      companies: fixture.companies,
      now: () => BASE_NOW,
    });

    // Duplicate generation MUST be rejected before overwriting immutable shards
    await expect(
      publishShardedFallbackV2({
        bucket: mem.bucket,
        generation: "gen-r4c-001",
        jobs: fixture.jobs,
        companies: fixture.companies,
        now: () => BASE_NOW,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_GENERATION" });

    // Real Worker instance with NO injected fallback function — must bind env.CATALOGUE_ARCHIVE!
    const worker = createCloudflareWorker({
      gatewayDeps: {
        fetcher: vi.fn(async () => new Response("origin down", { status: 503 })),
        requireUsageEvidence: false,
        now: () => BASE_NOW,
      },
    });
    const env: WorkerEnv = {
      ASSETS: makeAssets(),
      VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
      CATALOGUE_ORIGIN_SECRET: TEST_ORIGIN_SECRET,
      CATALOGUE_ARCHIVE: mem.bucket as unknown as CloudflareR2BucketLike,
      CATALOGUE_FALLBACK_CURSOR_SECRET: TEST_CURSOR_SECRET,
      CAREERRADAR_CF_ENV: "staging",
    };

    const res = await worker.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs&limit=24", {
        headers: { "cf-connecting-ip": "198.51.100.10" },
      }),
      env,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-catalogue-cache")).toBe("FALLBACK");
    expect(res.headers.get("x-catalogue-fallback")).toBe("sharded-v2");
    const text = await res.text();
    expect(text).not.toContain("private-apply.example.com");
    expect(text).not.toContain("boards.greenhouse.io");
    const parsed = JSON.parse(text);
    expect(parsed.rows).toHaveLength(24);
    expect(parsed.nextCursor).toBeTruthy();

    // Unsupported filter returns truthful EMERGENCY_FALLBACK_LIMITED
    const limited = await worker.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs&query=backend", {
        headers: { "cf-connecting-ip": "198.51.100.10" },
      }),
      env,
    );
    expect(limited.status).toBe(503);
    expect(limited.headers.get("retry-after")).toBe("300");
    expect(limited.headers.get("cache-control")).toBe("no-store");
    expect((await limited.json()).code).toBe("EMERGENCY_FALLBACK_LIMITED");
  });

  it("wires UsageEvidence RPC circuit breaker directly into Worker and fails closed", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("usage-evidence")) {
        return new Response("down", { status: 503 });
      }
      return new Response(JSON.stringify({ rows: [], total: 0 }), { status: 200 });
    });

    const worker = createCloudflareWorker({
      gatewayDeps: { fetcher: mockFetch as typeof fetch, now: () => BASE_NOW },
    });
    const env: WorkerEnv = {
      ASSETS: makeAssets(),
      VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
      CATALOGUE_ORIGIN_SECRET: TEST_ORIGIN_SECRET,
      USAGE_EVIDENCE_RPC_URL: "https://mock.supabase.co/rest/v1/rpc/usage-evidence",
      CATALOGUE_USAGE_SECRET: TEST_OPS_SECRET,
    };

    const res = await worker.fetch(
      new Request("https://careerradar.example/api/catalogue?action=jobs", {
        headers: { "cf-connecting-ip": "198.51.100.20" },
      }),
      env,
    );
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("CATALOGUE_READS_BLOCKED");
  });

  it("wires portable operational API handlers (/api/catalogue-{usage,alerts,purge}) and reserves MCP for R5A", async () => {
    const recordUsage = vi.fn(async () => ({ duplicate: false, rowsRead: 42, incomplete: false }));
    const sendOperationalAlert = vi.fn(async () => "telegram");
    const purge = vi.fn(async () => {});
    const prewarm = vi.fn(async () => ({ ready: true }));

    const worker = createCloudflareWorker({
      opsDeps: {
        usage: { recordUsage },
        alerts: { sendOperationalAlert },
        purge: { purge, prewarm },
      },
    });
    const env: WorkerEnv = {
      ASSETS: makeAssets(),
      CATALOGUE_ALERT_SECRET: TEST_OPS_SECRET,
      CATALOGUE_CACHE_PURGE_SECRET: TEST_OPS_SECRET,
    };

    // Usage: wrong method, missing auth, valid POST, oversized body
    expect((await worker.fetch(new Request("https://x.test/api/catalogue-usage"), env)).status).toBe(405);
    expect(
      (await worker.fetch(new Request("https://x.test/api/catalogue-usage", { method: "POST", body: "{}" }), env)).status,
    ).toBe(401);
    const usageOk = await worker.fetch(
      new Request("https://x.test/api/catalogue-usage", {
        method: "POST",
        headers: { authorization: `Bearer ${TEST_OPS_SECRET}`, "content-type": "application/json" },
        body: JSON.stringify({ requestId: "r1", rowsRead: 42 }),
      }),
      env,
    );
    expect(usageOk.status).toBe(200);
    expect((await usageOk.json()).accepted).toBe(true);
    const usageTooBig = await worker.fetch(
      new Request("https://x.test/api/catalogue-usage", {
        method: "POST",
        headers: { authorization: `Bearer ${TEST_OPS_SECRET}` },
        body: JSON.stringify({ pad: "x".repeat(5000) }),
      }),
      env,
    );
    expect(usageTooBig.status).toBe(503);

    // Alerts: valid operational alert
    const alertOk = await worker.fetch(
      new Request("https://x.test/api/catalogue-alerts", {
        method: "POST",
        headers: { authorization: `Bearer ${TEST_OPS_SECRET}`, "content-type": "application/json" },
        body: JSON.stringify({ operation: "PURGE_FAILED", message: "test alert" }),
      }),
      env,
    );
    expect(alertOk.status).toBe(200);
    expect((await alertOk.json()).channel).toBe("telegram");

    // Purge: valid POST
    const purgeOk = await worker.fetch(
      new Request("https://x.test/api/catalogue-purge", {
        method: "POST",
        headers: { authorization: `Bearer ${TEST_OPS_SECRET}` },
      }),
      env,
    );
    expect(purgeOk.status).toBe(200);
    expect((await purgeOk.json()).purged).toBe(true);

    // Disabled assistant fails closed with no-store via real R5A assistantCore
    const mcpRes = await worker.fetch(new Request("https://x.test/mcp"), env);
    expect(mcpRes.status).toBe(503);
    expect(mcpRes.headers.get("cache-control")).toBe("no-store");
    expect((await mcpRes.json()).error).toBe("temporarily_unavailable");
  });

  it("delegates Vercel catalogueProxy.ts directly to shared catalogueGatewayCore", async () => {
    const prevUrl = process.env.VITE_PUBLIC_CATALOGUE_URL;
    const prevSecret = process.env.CATALOGUE_ORIGIN_SECRET;
    process.env.VITE_PUBLIC_CATALOGUE_URL = "https://mock.supabase.co/functions/v1/catalogue";
    process.env.CATALOGUE_ORIGIN_SECRET = TEST_ORIGIN_SECRET;

    try {
      const breaker = new CatalogueUsageCircuitBreaker(
        async () => {
          throw new Error("EVIDENCE_DOWN");
        },
        { expectedMonth: () => "2026-12", now: () => BASE_NOW },
      );
      const proxy = createCatalogueProxy({
        usageBreaker: breaker,
        fetcher: vi.fn(async () => new Response(JSON.stringify({ rows: [] }), { status: 200 })),
      });
      const { req, res, resHeaders, getBody } = makeNodeReqRes("/api/catalogue?action=jobs");
      await proxy(req, res);

      expect(res.statusCode).toBe(503);
      expect(resHeaders["vercel-cache-tag"]).toBe("careerradar-public-catalogue");
      expect(resHeaders["server-timing"]).toMatch(/^proxy;dur=/);
      expect(JSON.parse(getBody()).code).toBe("CATALOGUE_READS_BLOCKED");
    } finally {
      if (prevUrl === undefined) delete process.env.VITE_PUBLIC_CATALOGUE_URL;
      else process.env.VITE_PUBLIC_CATALOGUE_URL = prevUrl;
      if (prevSecret === undefined) delete process.env.CATALOGUE_ORIGIN_SECRET;
      else process.env.CATALOGUE_ORIGIN_SECRET = prevSecret;
    }
  });
});
