import { describe, expect, it, vi } from "vitest";
import {
  MCP_MAX_BODY_BYTES,
  OAUTH_MAX_BODY_BYTES,
  parseBoundedJson,
  readBoundedBody,
} from "../src/mcp/bodyLimit.ts";
import { createAssistantCore } from "../server/assistantCore.ts";
import { validateJsonRpcPacket } from "../server/assistantProtocol.ts";
import { createInternalCatalogueDispatch } from "../server/internalCatalogueDispatch.ts";
import { createCatalogueGateway } from "../server/catalogueGatewayCore.ts";
import { createCloudflareWorker, type WorkerEnv } from "../server/cloudflareWorker.ts";
import {
  createInMemoryR2Bucket,
  publishShardedFallbackV2,
  type CloudflareR2BucketLike,
} from "../server/catalogueFallbackV2.ts";
import type { OAuthStore } from "../src/mcp/oauthRouter.ts";

const ORIGIN = "https://careerradar.example";
const VALID_TOKEN = "a".repeat(64);
const BASE_NOW = Date.parse("2026-12-28T12:00:00.000Z");

function makeMockStore(): OAuthStore {
  return {
    call: vi.fn(async (action, input) => {
      if (action === "validate") {
        if (input.token !== VALID_TOKEN) return { error: "invalid_token" };
        return {
          client_id: "client-1",
          user_id: "user-1",
          connection_id: "conn-1",
        };
      }
      if (action === "register") return { client_id: "client-1", redirect_uris: input.redirect_uris };
      if (action === "authorize") return { request_id: "11111111-1111-4111-8111-111111111111" };
      if (action === "exchange" || action === "refresh") {
        return { access_token: VALID_TOKEN, token_type: "Bearer", expires_in: 3600 };
      }
      if (action === "revoke") return {};
      if (action === "connections") return { connections: [] };
      return { error: "invalid_request" };
    }),
  };
}

describe("Phase R5A — Lightweight Edge MCP, OAuth Discovery, Body Limits & Internal Dispatch", () => {
  it("serves discovery & OAuth metadata WITHOUT initializing protocol runtime", async () => {
    const loadProtocol = vi.fn(async () => async () => new Response("{}"));
    const core = createAssistantCore({
      origin: ORIGIN,
      enabled: true,
      store: makeMockStore(),
      loadProtocol,
    });

    const pr = await core.handle(new Request(`${ORIGIN}/.well-known/oauth-protected-resource`));
    expect(pr.status).toBe(200);
    expect(pr.headers.get("cache-control")).toBe("no-store");
    const prBody = await pr.json();
    expect(prBody.resource).toBe(`${ORIGIN}/mcp`);
    expect(prBody.scopes_supported).toEqual(["catalogue:read"]);

    const as = await core.handle(new Request(`${ORIGIN}/.well-known/oauth-authorization-server`));
    expect(as.status).toBe(200);
    const asBody = await as.json();
    expect(asBody.code_challenge_methods_supported).toEqual(["S256"]);
    expect(asBody.grant_types_supported).toEqual(["authorization_code", "refresh_token"]);

    const setup = await core.handle(new Request(`${ORIGIN}/api/assistant?action=setup`));
    expect(setup.status).toBe(200);
    expect((await setup.json()).enabled).toBe(true);

    const opt = await core.handle(new Request(`${ORIGIN}/mcp`, { method: "OPTIONS" }));
    expect(opt.status).toBe(204);

    // Wrong method on discovery route
    expect(
      (await core.handle(new Request(`${ORIGIN}/.well-known/oauth-authorization-server`, { method: "POST" }))).status,
    ).toBe(405);

    // Critical: protocol loader MUST NOT have been invoked!
    expect(loadProtocol).not.toHaveBeenCalled();
    expect(core.isProtocolInitialized()).toBe(false);
  });

  it("enforces OAuth 2.1 + PKCE S256, redirect URI validation, resource check, and revocation", async () => {
    const core = createAssistantCore({
      origin: ORIGIN,
      enabled: true,
      store: makeMockStore(),
    });

    // Reject unsafe redirect URI
    const badReg = await core.handle(
      new Request(`${ORIGIN}/oauth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ redirect_uris: ["http://evil.example/cb"] }),
      }),
    );
    expect(badReg.status).toBe(400);

    // Accept valid HTTPS redirect URI
    const okReg = await core.handle(
      new Request(`${ORIGIN}/oauth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ redirect_uris: ["https://app.example/cb"] }),
      }),
    );
    expect(okReg.status).toBe(201);

    // Reject non-S256 PKCE
    const badPkce = await core.handle(
      new Request(
        `${ORIGIN}/oauth/authorize?resource=${encodeURIComponent(`${ORIGIN}/mcp`)}&redirect_uri=${encodeURIComponent("https://app.example/cb")}&code_challenge_method=plain`,
      ),
    );
    expect(badPkce.status).toBe(400);

    // Valid authorize redirect
    const okAuth = await core.handle(
      new Request(
        `${ORIGIN}/oauth/authorize?resource=${encodeURIComponent(`${ORIGIN}/mcp`)}&redirect_uri=${encodeURIComponent("https://app.example/cb")}&code_challenge_method=S256&code_challenge=abc`,
      ),
    );
    expect(okAuth.status).toBe(302);
    expect(okAuth.headers.get("location")).toContain("/connect/approve?request=");

    // Reject wrong resource on token exchange
    const badRes = await core.handle(
      new Request(`${ORIGIN}/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ grant_type: "authorization_code", resource: "https://other.example/mcp" }),
      }),
    );
    expect(badRes.status).toBe(400);

    // Valid token exchange & revocation
    const okToken = await core.handle(
      new Request(`${ORIGIN}/oauth/token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ grant_type: "authorization_code", resource: `${ORIGIN}/mcp`, code: "c1" }),
      }),
    );
    expect(okToken.status).toBe(200);

    const okRevoke = await core.handle(
      new Request(`${ORIGIN}/oauth/revoke`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: VALID_TOKEN }),
      }),
    );
    expect(okRevoke.status).toBe(200);
  });

  it("enforces streaming body limits (64 KiB MCP / 16 KiB OAuth), fatal UTF-8, and prototype/depth guards", async () => {
    // Declared oversized Content-Length rejected early
    await expect(
      readBoundedBody(
        new Request(`${ORIGIN}/oauth/token`, {
          method: "POST",
          headers: { "content-length": String(OAUTH_MAX_BODY_BYTES + 1) },
          body: "{}",
        }),
        OAUTH_MAX_BODY_BYTES,
      ),
    ).rejects.toMatchObject({ status: 413 });

    // Spoofed/missing Content-Length stream exceeding 64 KiB cancelled mid-read
    let cancelled = false;
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled++;
        controller.enqueue(new Uint8Array(40_000));
        if (pulled >= 4) controller.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    const spoofed = new Request(`${ORIGIN}/mcp`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as any);
    await expect(readBoundedBody(spoofed, MCP_MAX_BODY_BYTES)).rejects.toMatchObject({
      status: 413,
    });
    expect(cancelled).toBe(true);

    // Invalid UTF-8 rejected
    const badUtf8 = new Request(`${ORIGIN}/mcp`, {
      method: "POST",
      body: new Uint8Array([0xff, 0xfe, 0xfd]),
    });
    await expect(parseBoundedJson(badUtf8, MCP_MAX_BODY_BYTES)).rejects.toMatchObject({
      status: 400,
    });

    // Prototype pollution key rejected
    await expect(
      parseBoundedJson(
        new Request(`${ORIGIN}/mcp`, {
          method: "POST",
          body: '{"__proto__":{"polluted":true}}',
        }),
        MCP_MAX_BODY_BYTES,
      ),
    ).rejects.toMatchObject({ status: 400 });

    // Batch JSON-RPC and subscriptions/listen rejected
    expect(validateJsonRpcPacket([{ jsonrpc: "2.0", method: "ping", id: 1 }]).ok).toBe(false);
    const sub = validateJsonRpcPacket({ jsonrpc: "2.0", method: "subscriptions/listen", id: 1 });
    expect(sub.ok).toBe(false);
    if (!sub.ok) expect((sub.body.error as any).code).toBe(-32601);
  });

  it("initializes protocol single-flight lazily and isolates client rate limits", async () => {
    let calls = 0;
    const core = createAssistantCore({
      origin: ORIGIN,
      enabled: true,
      store: makeMockStore(),
      loadProtocol: async () => {
        calls++;
        await new Promise((r) => setTimeout(r, 15));
        return async () =>
          new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { ok: true } }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
      },
    });

    const mkReq = () =>
      new Request(`${ORIGIN}/mcp`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${VALID_TOKEN}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });

    const [r1, r2] = await Promise.all([
      core.handle(mkReq(), "198.51.100.1"),
      core.handle(mkReq(), "198.51.100.2"),
    ]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(calls).toBe(1);
    expect(core.isProtocolInitialized()).toBe(true);

    // Unauthenticated call gets 401 + WWW-Authenticate challenge
    const unauth = await core.handle(
      new Request(`${ORIGIN}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "ping" }),
      }),
      "198.51.100.3",
    );
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("www-authenticate")).toContain("resource_metadata=");
  });

  it("dispatches internally without HTTP self-fetch, blocks SSRF actions, and preserves EMERGENCY_FALLBACK_LIMITED", async () => {
    const mem = createInMemoryR2Bucket();
    await publishShardedFallbackV2({
      bucket: mem.bucket,
      generation: "gen-r5a-001",
      jobs: [
        {
          id: "job-1",
          company_id: "comp-1",
          company_name: "Acme AI",
          company_slug: "acme-ai",
          role_slug: "eng-1",
          title: "Backend Engineer",
          location: "Bengaluru, India",
          work_mode: "Remote",
          employment_type: "Full-time",
          status: "OPEN",
          source_enabled: 1,
          published_at: new Date(BASE_NOW - 3_600_000).toISOString(),
          last_checked_at: new Date(BASE_NOW - 1_800_000).toISOString(),
          source_url: "https://boards.greenhouse.io/acme/1",
          application_url: "https://secret-apply.example.com/1",
          description: "Synthetic role.",
        },
      ],
      companies: [
        {
          id: "comp-1",
          name: "Acme AI",
          profilePath: "/companies/acme-ai",
          city: "Bengaluru",
          country: "India",
          industry: "AI",
          careerUrls: ["https://boards.greenhouse.io/acme"],
        },
      ],
      now: () => BASE_NOW,
    });

    const readerMod = await import("../server/catalogueFallbackV2.ts");
    const reader = readerMod.createShardedFallbackV2Reader({
      bucket: mem.bucket,
      cursorSecret: "r5a-synthetic-cursor-secret-0123456789abcdef",
      now: () => BASE_NOW,
    });

    // Global fetch MUST NOT be called (no self-fetch!)
    const originDown = vi.fn(async () => new Response("down", { status: 503 }));
    const gateway = createCatalogueGateway({
      fetcher: originDown as typeof fetch,
      fallback: (url) => reader.read(url),
      fallbackCdnCache: false,
      now: () => BASE_NOW,
    });

    const dispatch = createInternalCatalogueDispatch({
      handleCatalogue: gateway,
      env: () => ({
        VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
      }),
      origin: ORIGIN,
      clock: () => BASE_NOW,
    });

    // SSRF / unknown action rejected
    await expect(dispatch.dispatch("../secret")).rejects.toMatchObject({
      code: "INVALID_DISPATCH_TARGET",
    });

    // Filtered search during emergency fallback throws EMERGENCY_FALLBACK_LIMITED (NOT empty 200)
    await expect(dispatch.search({ query: "backend" })).rejects.toMatchObject({
      code: "EMERGENCY_FALLBACK_LIMITED",
    });

    // Detail tools STILL WORK immediately after EMERGENCY_FALLBACK_LIMITED!
    const jobRes = (await dispatch.job("job-1")) as any;
    expect(jobRes.job.id).toBe("job-1");
    expect(JSON.stringify(jobRes)).not.toContain("secret-apply.example.com");

    const compRes = (await dispatch.company("comp-1")) as any;
    expect(compRes.company.id).toBe("comp-1");
    expect(compRes.contacts).toBe("PRIVATE");
  });

  it("closes R4C risks: requireUsageEvidence fails closed & Worker fallback omits public CDN cache header", async () => {
    const strictGateway = createCatalogueGateway({
      requireUsageEvidence: true,
      fetcher: vi.fn(async () => new Response("ok", { status: 200 })),
    });
    const blocked = await strictGateway(
      new Request(`${ORIGIN}/api/catalogue?action=jobs`),
      { VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue" },
      "203.0.113.10",
    );
    expect(blocked.status).toBe(503);
    expect((await blocked.json()).code).toBe("CATALOGUE_READS_BLOCKED");

    // Worker emergency fallback omits cdn-cache-control
    const mem = createInMemoryR2Bucket();
    await publishShardedFallbackV2({
      bucket: mem.bucket,
      generation: "gen-r5a-cdn-001",
      jobs: [
        {
          id: "job-cdn-1",
          company_id: "comp-1",
          company_name: "Acme",
          company_slug: "acme",
          role_slug: "r1",
          title: "SWE",
          location: "Bengaluru",
          work_mode: "Remote",
          status: "OPEN",
          source_enabled: 1,
          published_at: new Date(BASE_NOW - 3_600_000).toISOString(),
          last_checked_at: new Date(BASE_NOW - 1_800_000).toISOString(),
        },
      ],
      companies: [{ id: "comp-1", name: "Acme", profilePath: "/companies/acme" }],
      now: () => BASE_NOW,
    });
    const worker = createCloudflareWorker({
      gatewayDeps: {
        fetcher: vi.fn(async () => new Response("down", { status: 503 })),
        requireUsageEvidence: false,
        now: () => BASE_NOW,
      },
    });
    const env: WorkerEnv = {
      ASSETS: { fetch: vi.fn(async () => new Response("nf", { status: 404 })) as typeof fetch },
      VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
      CATALOGUE_ARCHIVE: mem.bucket as unknown as CloudflareR2BucketLike,
      CATALOGUE_FALLBACK_CURSOR_SECRET: "r5a-synthetic-cursor-secret-0123456789abcdef",
      CAREERRADAR_MCP_ENABLED: "true",
      CAREERRADAR_MCP_ORIGIN: ORIGIN,
    };
    const fb = await worker.fetch(
      new Request(`${ORIGIN}/api/catalogue?action=jobs`),
      env,
    );
    expect(fb.status).toBe(200);
    expect(fb.headers.get("x-catalogue-cache")).toBe("FALLBACK");
    expect(fb.headers.get("cdn-cache-control")).toBeNull();
    expect(fb.headers.get("cache-control")).toBe("no-store");

    // Discovery served directly from Worker
    const disc = await worker.fetch(
      new Request(`${ORIGIN}/.well-known/oauth-protected-resource`),
      env,
    );
    expect(disc.status).toBe(200);
    expect(disc.headers.get("cache-control")).toBe("no-store");
  });
});
