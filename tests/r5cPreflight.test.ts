import { describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  ACTIVE_POINTER_KEY,
  GENERATION_PREFIX,
  createInMemoryR2Bucket,
  publishShardedFallbackV2,
} from "../server/catalogueFallbackV2.ts";
import { createCatalogueProxy } from "../server/catalogueProxy.ts";
import { createCloudflareWorker, type WorkerEnv } from "../server/cloudflareWorker.ts";
import { handleOAuthRequest, type OAuthStore } from "../src/mcp/oauthRouter.ts";

const BASE_NOW = Date.parse("2026-12-28T12:00:00.000Z");

function makeNodeReqRes(url: string) {
  const req = Readable.from([]) as IncomingMessage;
  req.url = url;
  req.method = "GET";
  req.headers = {};
  (req as any).socket = { remoteAddress: "203.0.113.77" };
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

function makeFixture() {
  return {
    jobs: [
      {
        id: "job-r5c-1",
        company_id: "comp-1",
        company_name: "Acme Preflight",
        company_slug: "acme-preflight",
        role_slug: "swe-1",
        title: "Software Engineer",
        location: "Bengaluru, India",
        work_mode: "Remote",
        status: "OPEN",
        source_enabled: 1,
        published_at: new Date(BASE_NOW - 3_600_000).toISOString(),
        last_checked_at: new Date(BASE_NOW - 1_800_000).toISOString(),
        source_url: "https://boards.greenhouse.io/acme/1",
        application_url: "https://private.example.com/1",
      },
    ],
    companies: [
      {
        id: "comp-1",
        name: "Acme Preflight",
        profilePath: "/companies/acme-preflight",
        careerUrls: ["https://boards.greenhouse.io/acme"],
      },
    ],
  };
}

describe("Phase R5C Preflight Safety Gates", () => {
  it("enforces mandatory usage evidence on Vercel even when VERCEL_ENV is missing, malformed, or flag is false", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevEnv = process.env.VERCEL_ENV;
    const prevFlag = process.env.CAREERRADAR_REQUIRE_USAGE_EVIDENCE;
    const prevUrl = process.env.VITE_PUBLIC_CATALOGUE_URL;
    process.env.VITE_PUBLIC_CATALOGUE_URL = "https://mock.supabase.co/functions/v1/catalogue";
    process.env.CAREERRADAR_REQUIRE_USAGE_EVIDENCE = "false";
    process.env.NODE_ENV = "production";

    try {
      for (const nodeEnv of ["production", "test", "development", undefined]) {
        if (nodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = nodeEnv;
        for (const vercelEnv of [undefined, "prod-typo", "preview", "production"]) {
          if (vercelEnv === undefined) delete process.env.VERCEL_ENV;
          else process.env.VERCEL_ENV = vercelEnv;
          const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
          const proxy = createCatalogueProxy({ fetcher: fetcher as typeof fetch });
          const { req, res, resHeaders, getBody } = makeNodeReqRes("/api/catalogue?action=jobs");
          await proxy(req, res);

          expect(res.statusCode).toBe(503);
          expect(resHeaders["cache-control"]).toBe("no-store");
          expect(JSON.parse(getBody()).code).toBe("CATALOGUE_READS_BLOCKED");
          expect(fetcher).not.toHaveBeenCalled();
        }
      }
    } finally {
      if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv;
      if (prevEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevEnv;
      if (prevFlag === undefined) delete process.env.CAREERRADAR_REQUIRE_USAGE_EVIDENCE;
      else process.env.CAREERRADAR_REQUIRE_USAGE_EVIDENCE = prevFlag;
      if (prevUrl === undefined) delete process.env.VITE_PUBLIC_CATALOGUE_URL;
      else process.env.VITE_PUBLIC_CATALOGUE_URL = prevUrl;
    }
  });

  it("cannot bypass mandatory usage evidence in Worker via missing, malformed, or false env vars", async () => {
    const worker = createCloudflareWorker({
      gatewayDeps: { fetcher: vi.fn(async () => new Response("{}", { status: 200 })) },
    });
    for (const cfEnv of [undefined, "prod-typo" as any, "staging" as const, "production" as const]) {
      const env: WorkerEnv = {
        ASSETS: { fetch: vi.fn(async () => new Response("nf", { status: 404 })) as typeof fetch },
        VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
        ...(cfEnv !== undefined ? { CAREERRADAR_CF_ENV: cfEnv } : {}),
        CAREERRADAR_REQUIRE_USAGE_EVIDENCE: "false",
      };
      const res = await worker.fetch(new Request("https://x.test/api/catalogue?action=jobs"), env);
      expect(res.status).toBe(503);
      expect((await res.json()).code).toBe("CATALOGUE_READS_BLOCKED");
    }
  });

  it("rejects missing code_challenge_method on /oauth/authorize before hitting RPC store", async () => {
    const store: OAuthStore = { call: vi.fn(async () => ({ request_id: "x" })) };
    const res = await handleOAuthRequest(
      new Request(
        "https://careerradar.example/oauth/authorize?resource=https%3A%2F%2Fcareerradar.example%2Fmcp&redirect_uri=https%3A%2F%2Fapp.example%2Fcb&code_challenge=abc",
      ),
      { origin: "https://careerradar.example", store },
    );
    expect(res?.status).toBe(400);
    expect(store.call).not.toHaveBeenCalled();
  });

  it("rejects concurrent immutable manifest overwrite and classifies promotion errors as AMBIGUOUS_PROMOTION", async () => {
    const fixture = makeFixture();

    // 1. Concurrent manifest write returns null -> DUPLICATE_GENERATION (409)
    const mem1 = createInMemoryR2Bucket();
    const origPut1 = mem1.bucket.put.bind(mem1.bucket);
    const manifestConflictBucket = {
      ...mem1.bucket,
      async put(key: string, value: Uint8Array | string, opts?: any) {
        if (key === `${GENERATION_PREFIX}gen-man-dup/manifest.json`) return null;
        return origPut1(key, value, opts);
      },
    };
    await expect(
      publishShardedFallbackV2({
        bucket: manifestConflictBucket,
        generation: "gen-man-dup",
        jobs: fixture.jobs,
        companies: fixture.companies,
        now: () => BASE_NOW,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_GENERATION", status: 409 });

    // 2. Transport error during active.json promotion -> AMBIGUOUS_PROMOTION (503)
    const mem2 = createInMemoryR2Bucket();
    const origPut2 = mem2.bucket.put.bind(mem2.bucket);
    const ambiguousBucket = {
      ...mem2.bucket,
      async put(key: string, value: Uint8Array | string, opts?: any) {
        if (key === ACTIVE_POINTER_KEY) throw new Error("NETWORK_RESET");
        return origPut2(key, value, opts);
      },
    };
    await expect(
      publishShardedFallbackV2({
        bucket: ambiguousBucket,
        generation: "gen-ambig-001",
        jobs: fixture.jobs,
        companies: fixture.companies,
        now: () => BASE_NOW,
      }),
    ).rejects.toMatchObject({ code: "AMBIGUOUS_PROMOTION", status: 503 });
  });
});
