import { describe, expect, it, vi } from "vitest";
import { createCloudflareWorker, type WorkerEnv } from "../server/cloudflareWorker.ts";
import {
  createInMemoryR2Bucket,
  publishShardedFallbackV2,
  type CloudflareR2BucketLike,
} from "../server/catalogueFallbackV2.ts";
import type { OAuthStore } from "../src/mcp/oauthRouter.ts";

const ORIGIN = "https://careerradar.example";
const VALID_TOKEN = "b".repeat(64);
const EXPIRED_TOKEN = "c".repeat(64);
const REVOKED_TOKEN = "d".repeat(64);
const BASE_NOW = Date.parse("2026-12-28T12:00:00.000Z");

function makeStore(): OAuthStore {
  return {
    call: vi.fn(async (action, input) => {
      if (action === "validate") {
        if (input.token === VALID_TOKEN) {
          return { client_id: "c1", user_id: "u1", connection_id: "conn-1" };
        }
        if (input.token === EXPIRED_TOKEN || input.token === REVOKED_TOKEN) {
          return { error: "invalid_token" };
        }
        return { error: "invalid_token" };
      }
      return { error: "invalid_request" };
    }),
  };
}

function mcpReq(
  body: Record<string, unknown>,
  token = VALID_TOKEN,
  ip = "198.51.100.42",
) {
  return new Request(`${ORIGIN}/mcp`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "cf-connecting-ip": ip,
    },
    body: JSON.stringify(body),
  });
}

function makeFixture() {
  return {
    jobs: [
      {
        id: "job-r5b-1",
        company_id: "comp-r5b-1",
        company_name: "Acme Edge",
        company_slug: "acme-edge",
        role_slug: "edge-engineer",
        title: "Edge Runtime Engineer",
        location: "Bengaluru, India",
        work_mode: "Remote",
        employment_type: "Full-time",
        accepts_freshers: 1,
        skills: ["TypeScript", "Cloudflare"],
        status: "OPEN",
        source_enabled: 1,
        published_at: new Date(BASE_NOW - 3_600_000).toISOString(),
        last_checked_at: new Date(BASE_NOW - 1_800_000).toISOString(),
        source_url: "https://boards.greenhouse.io/acme/r5b-1",
        application_url: "https://private-apply.example.com/r5b-1",
        contact_email: "secret-recruiter@acme.example.com",
        description: "Build fast edge services. Apply at https://private-apply.example.com/r5b-1",
      },
    ],
    companies: [
      {
        id: "comp-r5b-1",
        name: "Acme Edge",
        profilePath: "/companies/acme-edge",
        city: "Bengaluru",
        country: "India",
        industry: "Infrastructure",
        careerUrls: ["https://boards.greenhouse.io/acme"],
        contact_email: "hidden@acme.example.com",
      },
    ],
  };
}

describe("Phase R5B — Dependency-Free Edge MCP Execution via Real Cloudflare Worker", () => {
  it("executes initialize, notifications, ping, tools/list, and all 4 tools via internal in-process dispatch (zero self-fetch)", async () => {
    const fixture = makeFixture();
    const externalFetchCalls: string[] = [];
    const upstreamFetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      externalFetchCalls.push(url);
      if (url.includes("action=jobs")) {
        return new Response(
          JSON.stringify({ rows: fixture.jobs, total: 1, nextCursor: null }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("action=job")) {
        return new Response(
          JSON.stringify({ job: fixture.jobs[0] }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("action=company")) {
        return new Response(
          JSON.stringify({ company: fixture.companies[0] }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("not found", { status: 404 });
    });

    const worker = createCloudflareWorker({
      assistantStore: makeStore(),
      gatewayDeps: {
        fetcher: upstreamFetcher as typeof fetch,
        requireUsageEvidence: false,
        now: () => BASE_NOW,
      },
    });
    const env: WorkerEnv = {
      ASSETS: { fetch: vi.fn(async () => new Response("nf", { status: 404 })) as typeof fetch },
      VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
      CATALOGUE_ORIGIN_SECRET: "r5b-origin-secret",
      CAREERRADAR_MCP_ENABLED: "true",
      CAREERRADAR_MCP_ORIGIN: ORIGIN,
    };

    // 1. Discovery MUST NOT initialize protocol
    const disc = await worker.fetch(
      new Request(`${ORIGIN}/.well-known/oauth-protected-resource`),
      env,
    );
    expect(disc.status).toBe(200);
    expect(worker.isProtocolInitialized()).toBe(false);

    // 2. initialize (version negotiation)
    const initRes = await worker.fetch(
      mcpReq({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-11-25" },
      }),
      env,
    );
    expect(initRes.status).toBe(200);
    expect(worker.isProtocolInitialized()).toBe(true);
    const initBody = await initRes.json();
    expect(initBody.result.protocolVersion).toBe("2025-11-25");
    expect(initBody.result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(initBody.result.serverInfo.name).toBe("careerradar");

    // Unknown version falls back to 2025-06-18
    const initFallback = await worker.fetch(
      mcpReq({
        jsonrpc: "2.0",
        id: 2,
        method: "initialize",
        params: { protocolVersion: "2099-01-01" },
      }),
      env,
    );
    expect((await initFallback.json()).result.protocolVersion).toBe("2025-06-18");

    // 3. notifications/initialized -> 202 Accepted
    const notif = await worker.fetch(
      mcpReq({ jsonrpc: "2.0", method: "notifications/initialized" }),
      env,
    );
    expect(notif.status).toBe(202);

    // 4. ping
    const ping = await worker.fetch(
      mcpReq({ jsonrpc: "2.0", id: 3, method: "ping" }),
      env,
    );
    expect((await ping.json()).result).toEqual({});

    // 5. tools/list -> exact 4 tools
    const list = await worker.fetch(
      mcpReq({ jsonrpc: "2.0", id: 4, method: "tools/list" }),
      env,
    );
    const toolNames = (await list.json()).result.tools.map((t: any) => t.name);
    expect(toolNames).toEqual([
      "careerradar_status",
      "careerradar_search_jobs",
      "careerradar_get_job",
      "careerradar_get_company",
    ]);

    // 6. Tool 1: careerradar_status (0 internal invocations)
    const statusRes = await worker.fetch(
      mcpReq({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "careerradar_status", arguments: {} } }),
      env,
    );
    const statusJson = JSON.parse((await statusRes.json()).result.content[0].text);
    expect(statusJson.scope).toBe("catalogue:read");
    expect(worker.getInternalCatalogueInvocations()).toBe(0);

    // 7. Tool 2: careerradar_search_jobs (in-process internal dispatch)
    const searchRes = await worker.fetch(
      mcpReq({
        jsonrpc: "2.0",
        id: 6,
        method: "tools/call",
        params: { name: "careerradar_search_jobs", arguments: { query: "edge", limit: 5 } },
      }),
      env,
    );
    const searchBody = await searchRes.json();
    expect(searchBody.result.isError).toBeUndefined();
    const searchData = JSON.parse(searchBody.result.content[0].text);
    expect(searchData.jobs).toHaveLength(1);
    expect(searchData.jobs[0].id).toBe("job-r5b-1");
    expect(JSON.stringify(searchData)).not.toContain("private-apply.example.com");

    // 8. Tool 3: careerradar_get_job
    const jobRes = await worker.fetch(
      mcpReq({
        jsonrpc: "2.0",
        id: 7,
        method: "tools/call",
        params: { name: "careerradar_get_job", arguments: { id: "job-r5b-1" } },
      }),
      env,
    );
    const jobData = JSON.parse((await jobRes.json()).result.content[0].text);
    expect(jobData.job.id).toBe("job-r5b-1");
    expect(JSON.stringify(jobData)).not.toContain("private-apply.example.com");
    expect(JSON.stringify(jobData)).not.toContain("secret-recruiter@");

    // 9. Tool 4: careerradar_get_company
    const compRes = await worker.fetch(
      mcpReq({
        jsonrpc: "2.0",
        id: 8,
        method: "tools/call",
        params: { name: "careerradar_get_company", arguments: { id: "comp-r5b-1" } },
      }),
      env,
    );
    const compData = JSON.parse((await compRes.json()).result.content[0].text);
    expect(compData.company.id).toBe("comp-r5b-1");
    expect(compData.contacts).toBe("PRIVATE");

    // Verify ZERO external HTTP self-fetch to careerradar.example/api/catalogue!
    expect(worker.getInternalCatalogueInvocations()).toBe(3);
    expect(externalFetchCalls.some((u) => u.startsWith(ORIGIN))).toBe(false);
    expect(externalFetchCalls.every((u) => u.startsWith("https://mock.supabase.co/"))).toBe(true);
  });

  it("rejects invalid/expired/revoked tokens, unknown tools, and strict argument violations", async () => {
    const worker = createCloudflareWorker({ assistantStore: makeStore() });
    const env: WorkerEnv = {
      ASSETS: { fetch: vi.fn(async () => new Response("nf", { status: 404 })) as typeof fetch },
      CAREERRADAR_MCP_ENABLED: "true",
      CAREERRADAR_MCP_ORIGIN: ORIGIN,
    };

    for (const badToken of [EXPIRED_TOKEN, REVOKED_TOKEN, "short"]) {
      const res = await worker.fetch(
        mcpReq({ jsonrpc: "2.0", id: 1, method: "tools/list" }, badToken),
        env,
      );
      expect(res.status).toBe(401);
    }

    // Unknown tool -> -32602
    const unk = await worker.fetch(
      mcpReq({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "resume_analyze", arguments: {} } }),
      env,
    );
    expect((await unk.json()).error.code).toBe(-32602);

    // Extra arg / missing query+location / limit > 10 -> isError: true
    for (const badArgs of [
      { query: "swe", extra: true },
      {},
      { query: "swe", limit: 11 },
    ]) {
      const res = await worker.fetch(
        mcpReq({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "careerradar_search_jobs", arguments: badArgs },
        }),
        env,
      );
      const body = await res.json();
      expect(body.result.isError).toBe(true);
      expect(JSON.parse(body.result.content[0].text).code).toBe("INVALID_ARGUMENTS");
    }
  });

  it("serves Sharded V2 R2 emergency fallback through Worker /mcp (filtered search limited, detail tools work)", async () => {
    const mem = createInMemoryR2Bucket();
    const fixture = makeFixture();
    await publishShardedFallbackV2({
      bucket: mem.bucket,
      generation: "gen-r5b-001",
      jobs: fixture.jobs,
      companies: fixture.companies,
      now: () => BASE_NOW,
    });

    const worker = createCloudflareWorker({
      assistantStore: makeStore(),
      gatewayDeps: {
        fetcher: vi.fn(async () => new Response("origin down", { status: 503 })),
        requireUsageEvidence: false,
        now: () => BASE_NOW,
      },
    });
    const env: WorkerEnv = {
      ASSETS: { fetch: vi.fn(async () => new Response("nf", { status: 404 })) as typeof fetch },
      VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
      CATALOGUE_ARCHIVE: mem.bucket as unknown as CloudflareR2BucketLike,
      CATALOGUE_FALLBACK_CURSOR_SECRET: "r5b-synthetic-cursor-secret-0123456789abcdef",
      CAREERRADAR_MCP_ENABLED: "true",
      CAREERRADAR_MCP_ORIGIN: ORIGIN,
    };

    // Filtered search -> truthful EMERGENCY_FALLBACK_LIMITED (isError: true, NOT empty 200)
    const searchRes = await worker.fetch(
      mcpReq({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "careerradar_search_jobs", arguments: { query: "edge" } },
      }),
      env,
    );
    const searchBody = await searchRes.json();
    expect(searchBody.result.isError).toBe(true);
    expect(JSON.parse(searchBody.result.content[0].text).code).toBe("EMERGENCY_FALLBACK_LIMITED");

    // Detail tools STILL WORK via R2 V2!
    const jobRes = await worker.fetch(
      mcpReq({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "careerradar_get_job", arguments: { id: "job-r5b-1" } },
      }),
      env,
    );
    const jobBody = await jobRes.json();
    expect(jobBody.result.isError).toBeUndefined();
    const jobData = JSON.parse(jobBody.result.content[0].text);
    expect(jobData.job.id).toBe("job-r5b-1");
    expect(JSON.stringify(jobData)).not.toContain("private-apply.example.com");
  });

  it("defeats concurrent same-generation R2 publication races & enforces CAREERRADAR_REQUIRE_USAGE_EVIDENCE", async () => {
    const mem = createInMemoryR2Bucket();
    const fixture = makeFixture();
    const [r1, r2] = await Promise.allSettled([
      publishShardedFallbackV2({
        bucket: mem.bucket,
        generation: "gen-race-same-001",
        jobs: fixture.jobs,
        companies: fixture.companies,
        now: () => BASE_NOW,
      }),
      publishShardedFallbackV2({
        bucket: mem.bucket,
        generation: "gen-race-same-001",
        jobs: fixture.jobs,
        companies: fixture.companies,
        now: () => BASE_NOW,
      }),
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason.code).toBe("DUPLICATE_GENERATION");

    // Worker fails closed when CAREERRADAR_REQUIRE_USAGE_EVIDENCE=true and evidence is missing
    const worker = createCloudflareWorker({
      gatewayDeps: { fetcher: vi.fn(async () => new Response("ok", { status: 200 })) },
    });
    const env: WorkerEnv = {
      ASSETS: { fetch: vi.fn(async () => new Response("nf", { status: 404 })) as typeof fetch },
      VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
      CAREERRADAR_REQUIRE_USAGE_EVIDENCE: "true",
    };
    const blocked = await worker.fetch(new Request(`${ORIGIN}/api/catalogue?action=jobs`), env);
    expect(blocked.status).toBe(503);
    expect((await blocked.json()).code).toBe("CATALOGUE_READS_BLOCKED");
  });
});
