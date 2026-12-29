/**
 * Isolated private R5C hosted staging verification Worker (Phase R5C).
 *
 * SAFETY GUARANTEES:
 * - Wraps the real `createCloudflareWorker()` from `server/cloudflareWorker.ts`.
 * - Zero production bindings: NO Turso, NO Supabase, NO Clerk, NO production R2 backups.
 * - Zero external network calls (synthetic upstream fetcher + synthetic OAuth store +
 *   synthetic usage-evidence provider).
 * - Strict R2 key prefix isolation (`r5c-staging/`) around `env.CATALOGUE_PRIVATE_R2`
 *   so existing objects in `careerradar-staging-fallback` are unreachable.
 * - Constant-time staging authentication gate (`R5C_STAGING_ACCESS_SECRET`) protecting
 *   every route (static assets, SPA, `/api/*`, `/mcp`, `/.well-known/*`, `/oauth/*`).
 *   Accepts HTTP Basic (`r5c:<secret>`) OR `X-CareerRadar-Staging-Access: <secret>` so
 *   MCP OAuth `Authorization: Bearer <token>` flows cleanly without weakening the gate.
 * - Stamps `X-Robots-Tag: noindex, nofollow, noarchive` and `Cache-Control: no-store`
 *   on every response.
 * - Never logs secrets or bearer tokens. Emits structured JSON telemetry per request
 *   for exact correlation with Cloudflare Workers Observability CPU measurements.
 */

import {
  CatalogueUsageCircuitBreaker,
  ORIGIN_AUTH_HEADER,
} from "../supabase/functions/_shared/catalogueOriginSecurity.ts";
import type { UsageEvidenceSnapshot } from "../supabase/functions/_shared/catalogueUsageConstants.ts";
import {
  adaptCloudflareR2Bucket,
  publishShardedFallbackV2,
  type CloudflareR2BucketLike,
} from "./catalogueFallbackV2.ts";
import { constantTimeEqual } from "./catalogueOpsCore.ts";
import { createCloudflareWorker, type WorkerEnv } from "./cloudflareWorker.ts";
import type { OAuthStore } from "../src/mcp/oauthRouter.ts";

export type R5CStagingEnv = WorkerEnv & {
  CATALOGUE_PRIVATE_R2: CloudflareR2BucketLike;
  R5C_STAGING_ACCESS_SECRET: string;
  R5C_CURSOR_SECRET: string;
  R5C_ORIGIN_SECRET: string;
};

type R5CScenario =
  | "healthy"
  | "emergency_fallback"
  | "evidence_failure"
  | "budget_exhausted";

const R5C_R2_PREFIX = "r5c-staging/";
const STAGING_HEADERS: Record<string, string> = {
  "x-robots-tag": "noindex, nofollow, noarchive",
  "cache-control": "no-store",
  "cdn-cache-control": "no-store",
  "vercel-cdn-cache-control": "no-store",
};

const SYNTHETIC_ORIGIN = "https://r5c-synthetic-upstream.supabase.co/functions/v1/catalogue";
const SYNTHETIC_FALLBACK_GEN = "r5c-staging-gen-001";

function applyStagingHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(STAGING_HEADERS)) {
    headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function unauthorizedStagingResponse(): Response {
  return new Response(
    JSON.stringify({ error: "staging_auth_required" }),
    {
      status: 401,
      headers: {
        "content-type": "application/json",
        "www-authenticate": 'Basic realm="CareerRadar R5C Isolated Staging", charset="UTF-8"',
        ...STAGING_HEADERS,
      },
    },
  );
}

function parseBasicPassword(authHeader: string): string | null {
  if (!authHeader.startsWith("Basic ")) return null;
  try {
    const decoded = atob(authHeader.slice(6).trim());
    const idx = decoded.indexOf(":");
    if (idx === -1) return null;
    return decoded.slice(idx + 1);
  } catch {
    return null;
  }
}

function isStagingAuthorized(request: Request, secret: string | undefined): boolean {
  const expected = secret?.trim() ?? "";
  if (expected.length < 16) return false;
  const headerKey = request.headers.get("x-careerradar-staging-access");
  if (headerKey && constantTimeEqual(expected, headerKey)) {
    return true;
  }
  const basicPwd = parseBasicPassword(request.headers.get("authorization") ?? "");
  if (basicPwd && constantTimeEqual(expected, basicPwd)) {
    return true;
  }
  return false;
}

/**
 * Physically isolates all R2 operations to `r5c-staging/` inside `careerradar-staging-fallback`.
 * Rejects empty keys, leading slashes, or path traversal (`..`).
 */
function createPrefixScopedR2(
  bucket: CloudflareR2BucketLike,
  prefix = R5C_R2_PREFIX,
): CloudflareR2BucketLike {
  const scopeKey = (key: string): string => {
    const clean = key.replace(/^\/+/, "");
    if (!clean || clean.includes("..") || clean.includes("\\")) {
      throw new Error("INVALID_SCOPED_R2_KEY");
    }
    return `${prefix}${clean}`;
  };
  return {
    get: (key) => bucket.get(scopeKey(key)),
    head: (key) => bucket.head(scopeKey(key)),
    ...(bucket.put
      ? { put: (key, value, options) => bucket.put!(scopeKey(key), value, options) }
      : {}),
  };
}

function makeSyntheticCatalogueData(nowMs: number) {
  const checkedAt = new Date(nowMs - 15 * 60_000).toISOString();
  const publishedAt = new Date(nowMs - 2 * 3600_000).toISOString();
  const companies = [
    {
      id: "r5c-comp-meesho",
      name: "Meesho (Synthetic R5C)",
      slug: "meesho-r5c",
      profilePath: "/companies/meesho-r5c",
      careerUrls: ["https://jobs.lever.co/r5c-synthetic-meesho"],
    },
    {
      id: "r5c-comp-inmobi",
      name: "InMobi (Synthetic R5C)",
      slug: "inmobi-r5c",
      profilePath: "/companies/inmobi-r5c",
      careerUrls: ["https://boards.greenhouse.io/r5c-synthetic-inmobi"],
    },
    {
      id: "r5c-comp-sarvam",
      name: "Sarvam AI (Synthetic R5C)",
      slug: "sarvam-r5c",
      profilePath: "/companies/sarvam-r5c",
      careerUrls: ["https://jobs.ashbyhq.com/r5c-synthetic-sarvam"],
    },
  ];

  const counts: Array<[typeof companies[number], number, string, string]> = [
    [companies[0]!, 60, "Bengaluru, India", "Software Engineer"],
    [companies[1]!, 64, "Bengaluru, India", "Backend Engineer"],
    [companies[2]!, 47, "Bengaluru, India", "ML Engineer"],
  ];

  const jobs: Array<Record<string, unknown>> = [];
  let seq = 1;
  for (const [comp, count, location, baseRole] of counts) {
    for (let i = 1; i <= count; i++) {
      const id = `r5c-job-${String(seq).padStart(3, "0")}`;
      seq++;
      jobs.push({
        id,
        company_id: comp.id,
        company_name: comp.name,
        company_slug: comp.slug,
        role_slug: `${comp.slug}-role-${i}`,
        title: `${baseRole} ${i} (Synthetic)`,
        location: i % 3 === 0 ? "Remote, India" : location,
        work_mode: i % 3 === 0 ? "Remote" : "Hybrid",
        employment_type: i % 10 === 0 ? "Internship" : "Full-time",
        experience_level: i % 4 === 0 ? "Fresher" : "Mid",
        status: "OPEN",
        source_enabled: 1,
        published_at: publishedAt,
        last_checked_at: checkedAt,
        description_text: `Synthetic R5C staging job description for ${baseRole} ${i} at ${comp.name}. No real employer opening.`,
        // Intentionally present upstream to prove redaction on all public/MCP paths:
        source_url: `https://private-ats.example.invalid/source/${id}`,
        application_url: `https://private-apply.example.invalid/apply/${id}`,
      });
    }
  }
  return { companies, jobs };
}

let cachedSyntheticTemplate: { companies: ReturnType<typeof makeSyntheticCatalogueData>["companies"]; jobs: ReturnType<typeof makeSyntheticCatalogueData>["jobs"] } | null = null;
function getSyntheticTemplate(nowMs: number) {
  if (!cachedSyntheticTemplate) {
    cachedSyntheticTemplate = makeSyntheticCatalogueData(nowMs);
  }
  return cachedSyntheticTemplate;
}

function handleSyntheticUpstream(
  url: URL,
  nowMs: number,
  scenario: R5CScenario,
  expectedOriginSecret: string,
): Response {
  if (!expectedOriginSecret) {
    return new Response(JSON.stringify({ error: "origin_not_configured" }), { status: 503 });
  }
  if (scenario === "emergency_fallback") {
    return new Response(
      JSON.stringify({ code: "CATALOGUE_READS_BLOCKED", error: "Simulated upstream outage" }),
      { status: 503, headers: { "content-type": "application/json" } },
    );
  }
  const { companies, jobs } = getSyntheticTemplate(nowMs);
  const action = url.searchParams.get("action") ?? "jobs";
  const q = (url.searchParams.get("query") ?? url.searchParams.get("q") ?? "").trim().toLowerCase();
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") ?? 20) || 20));
  const cursorRaw = url.searchParams.get("cursor");
  const offsetRaw = cursorRaw !== null ? Number(cursorRaw) : Number(url.searchParams.get("offset") ?? 0);
  const offset = Number.isSafeInteger(offsetRaw) && offsetRaw >= 0 ? offsetRaw : 0;

  if (action === "job") {
    const id = url.searchParams.get("id") ?? "";
    const slug = url.searchParams.get("slug") ?? "";
    const found = jobs.find((j) => (id && j.id === id) || (slug && j.role_slug === slug));
    if (!found) {
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ job: found }), {
      status: 200,
      headers: {
        "content-type": "application/json",
        "x-catalogue-rows-read": "1",
      },
    });
  }

  if (action === "company") {
    const id = url.searchParams.get("id") ?? "";
    const path = url.searchParams.get("path") ?? "";
    const slug = url.searchParams.get("slug") ?? "";
    const found = companies.find(
      (c) => (id && c.id === id) || (path && c.profilePath === path) || (slug && c.slug === slug),
    );
    if (!found) {
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    }
    const openJobs = jobs.filter((j) => j.company_id === found.id);
    return new Response(
      JSON.stringify({
        company: { ...found, openJobsCount: openJobs.length },
        rows: openJobs.slice(0, 10),
        total: openJobs.length,
      }),
      {
        status: 200,
        headers: {
          "content-type": "application/json",
          "x-catalogue-rows-read": "1",
        },
      },
    );
  }

  if (action === "companies") {
    return new Response(
      JSON.stringify({
        rows: companies.map((c) => ({
          ...c,
          openJobsCount: jobs.filter((j) => j.company_id === c.id).length,
        })),
        total: companies.length,
      }),
      {
        status: 200,
        headers: {
          "content-type": "application/json",
          "x-catalogue-rows-read": String(companies.length),
        },
      },
    );
  }

  const filtered = q
    ? jobs.filter(
        (j) =>
          String(j.title).toLowerCase().includes(q) ||
          String(j.company_name).toLowerCase().includes(q) ||
          String(j.location).toLowerCase().includes(q),
      )
    : jobs;
  const page = filtered.slice(offset, offset + limit);
  return new Response(
    JSON.stringify({
      rows: page,
      total: filtered.length,
      nextCursor: offset + limit < filtered.length ? String(offset + limit) : null,
      facets: { companies: companies.length },
    }),
    {
      status: 200,
      headers: {
        "content-type": "application/json",
        "x-catalogue-rows-read": String(page.length),
      },
    },
  );
}

/** Deterministic HMAC-signed synthetic OAuth token helper (no external DB needed). */
const enc = new TextEncoder();
const dec = new TextDecoder();

async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return [...new Uint8Array(sig)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomHex(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function createSyntheticOAuthStore(secret: string, nowFn: () => number): OAuthStore {
  const clients = new Map<string, { redirect_uris: string[]; client_name: string }>();
  const authRequests = new Map<string, Record<string, any>>();
  const authCodes = new Map<string, Record<string, any>>();
  const accessTokens = new Map<string, { exp: number; revoked: boolean; client_id: string; user_id: string; connection_id: string }>();
  const refreshTokens = new Map<string, { exp: number; revoked: boolean; client_id: string; user_id: string; connection_id: string }>();

  const seedValidToken = async () => hmacHex(secret, "r5c-oauth-valid-v1");
  const seedExpiredToken = async () => hmacHex(secret, "r5c-oauth-expired-v1");
  const seedRevokedToken = async () => hmacHex(secret, "r5c-oauth-revoked-v1");

  return {
    async call(action, input) {
      const now = nowFn();
      if (action === "validate") {
        const tok = String(input.token ?? "");
        const validDet = await seedValidToken();
        const expiredDet = await seedExpiredToken();
        const revokedDet = await seedRevokedToken();
        if (constantTimeEqual(tok, validDet)) {
          return {
            client_id: "r5c-client-synthetic",
            user_id: "00000000-0000-4000-8000-000000000501",
            connection_id: "00000000-0000-4000-8000-000000000502",
          };
        }
        if (constantTimeEqual(tok, expiredDet) || constantTimeEqual(tok, revokedDet)) {
          return { error: "invalid_token" };
        }
        const rec = accessTokens.get(tok);
        if (!rec || rec.revoked || rec.exp <= now) {
          return { error: "invalid_token" };
        }
        return {
          client_id: rec.client_id,
          user_id: rec.user_id,
          connection_id: rec.connection_id,
        };
      }
      if (action === "register") {
        const clientId = `r5c-cli-${randomHex(8)}`;
        clients.set(clientId, {
          redirect_uris: Array.isArray(input.redirect_uris) ? input.redirect_uris.map(String) : [],
          client_name: String(input.client_name ?? "R5C Test Client"),
        });
        return {
          client_id: clientId,
          redirect_uris: clients.get(clientId)!.redirect_uris,
          client_name: clients.get(clientId)!.client_name,
        };
      }
      if (action === "authorize") {
        const requestId = crypto.randomUUID();
        authRequests.set(requestId, { ...input, created_at: now });
        return { request_id: requestId };
      }
      if (action === "exchange") {
        const codeRec = authCodes.get(String(input.code ?? ""));
        if (!codeRec || codeRec.exp <= now) return { error: "invalid_grant" };
        const verifier = String(input.code_verifier ?? "");
        const hash = await crypto.subtle.digest("SHA-256", enc.encode(verifier));
        const b64u = btoa(String.fromCharCode(...new Uint8Array(hash)))
          .replace(/\+/g, "-")
          .replace(/\//g, "_")
          .replace(/=+$/, "");
        if (b64u !== codeRec.code_challenge) return { error: "invalid_grant" };
        authCodes.delete(String(input.code ?? ""));
        const accessToken = randomHex(32);
        const refreshToken = randomHex(32);
        accessTokens.set(accessToken, {
          exp: now + 3600_000,
          revoked: false,
          client_id: codeRec.client_id,
          user_id: "00000000-0000-4000-8000-000000000501",
          connection_id: "00000000-0000-4000-8000-000000000502",
        });
        refreshTokens.set(refreshToken, {
          exp: now + 86400_000,
          revoked: false,
          client_id: codeRec.client_id,
          user_id: "00000000-0000-4000-8000-000000000501",
          connection_id: "00000000-0000-4000-8000-000000000502",
        });
        return {
          access_token: accessToken,
          refresh_token: refreshToken,
          token_type: "Bearer",
          expires_in: 3600,
        };
      }
      if (action === "refresh") {
        const old = String(input.refresh_token ?? "");
        const rec = refreshTokens.get(old);
        if (!rec || rec.revoked || rec.exp <= now) return { error: "invalid_grant" };
        rec.revoked = true;
        const accessToken = randomHex(32);
        const refreshToken = randomHex(32);
        accessTokens.set(accessToken, { ...rec, exp: now + 3600_000, revoked: false });
        refreshTokens.set(refreshToken, { ...rec, exp: now + 86400_000, revoked: false });
        return {
          access_token: accessToken,
          refresh_token: refreshToken,
          token_type: "Bearer",
          expires_in: 3600,
        };
      }
      if (action === "revoke") {
        const tok = String(input.token ?? "");
        const a = accessTokens.get(tok);
        if (a) a.revoked = true;
        const r = refreshTokens.get(tok);
        if (r) r.revoked = true;
        return {};
      }
      return { error: "invalid_request" };
    },
  };
}

function makeEvidenceSnapshot(nowMs: number, exhausted: boolean): UsageEvidenceSnapshot {
  return {
    month: new Date(nowMs).toISOString().slice(0, 7),
    rowsRead: exhausted ? 130_000_000 : 12_500,
    cap: 125_000_000,
    incomplete: false,
    partialEventCount: 0,
    partialEvents: [],
    truncated: false,
  };
}

function parseScenario(raw: string | null): R5CScenario {
  if (
    raw === "emergency_fallback" ||
    raw === "evidence_failure" ||
    raw === "budget_exhausted"
  ) {
    return raw;
  }
  return "healthy";
}

function buildWorkerInstance(
  env: R5CStagingEnv,
  scenario: R5CScenario,
  oauthStore: OAuthStore,
  externalFetchCounter: { count: number },
  nowFn: () => number,
) {
  const breaker = new CatalogueUsageCircuitBreaker(
    async () => {
      if (scenario === "evidence_failure") {
        throw new Error("R5C_SIMULATED_EVIDENCE_OUTAGE");
      }
      return makeEvidenceSnapshot(nowFn(), scenario === "budget_exhausted");
    },
    { expectedMonth: () => new Date(nowFn()).toISOString().slice(0, 7), now: nowFn },
  );

  const syntheticFetcher: typeof fetch = async (input, init) => {
    const reqUrl = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
    if (reqUrl.origin === new URL(SYNTHETIC_ORIGIN).origin) {
      const providedSecret = new Headers(init?.headers).get(ORIGIN_AUTH_HEADER) ?? "";
      if (!constantTimeEqual(env.R5C_ORIGIN_SECRET, providedSecret)) {
        return new Response(JSON.stringify({ error: "unauthorized_origin" }), { status: 403 });
      }
      return handleSyntheticUpstream(reqUrl, nowFn(), scenario, env.R5C_ORIGIN_SECRET);
    }
    externalFetchCounter.count++;
    throw new Error(`EXTERNAL_FETCH_BLOCKED_IN_R5C_STAGING:${reqUrl.origin}`);
  };

  return createCloudflareWorker({
    assistantStore: oauthStore,
    gatewayDeps: {
      fetcher: syntheticFetcher,
      usageBreaker: breaker,
      requireOriginSecret: true,
      requireUsageEvidence: true,
      fallbackCdnCache: false,
      localCache: true,
      now: nowFn,
    },
  });
}

// Per-isolate warm cache (reused across warm requests; bypassed when X-R5C-Cold-Cache: 1).
let warmWorker: ReturnType<typeof createCloudflareWorker> | null = null;
let warmScenario: R5CScenario | null = null;
let warmOAuthStore: OAuthStore | null = null;
let isolateBootCount = 0;

export default {
  async fetch(request: Request, env: R5CStagingEnv): Promise<Response> {
    const r5cTag = request.headers.get("x-r5c-tag") ?? "";
    const nowFn = () => Date.now();
    const isColdIsolate = isolateBootCount === 0;
    isolateBootCount++;

    // 1. Staging auth gate protects EVERY route (assets, SPA, APIs, discovery, OAuth, MCP).
    if (!isStagingAuthorized(request, env.R5C_STAGING_ACCESS_SECRET)) {
      const res = unauthorizedStagingResponse();
      if (r5cTag) {
        console.log(JSON.stringify({ r5cTag, status: 401, gate: "staging_auth_denied", isColdIsolate }));
      }
      return res;
    }

    const url = new URL(request.url);
    const scopedR2 = createPrefixScopedR2(env.CATALOGUE_PRIVATE_R2, R5C_R2_PREFIX);

    // 2. Authenticated R5C-only helper endpoints (synthetic fixture seeding & token derivation).
    if (url.pathname === "/__r5c/seed-fallback" && request.method === "POST") {
      const nowMs = nowFn();
      const { companies, jobs } = makeSyntheticCatalogueData(nowMs);
      const genParam = url.searchParams.get("gen") ?? SYNTHETIC_FALLBACK_GEN;
      try {
        const result = await publishShardedFallbackV2({
          bucket: adaptCloudflareR2Bucket(scopedR2),
          generation: genParam,
          jobs,
          companies,
          now: nowFn,
          verifyReadBack: true,
        });
        const res = applyStagingHeaders(
          new Response(JSON.stringify({ ok: true, prefix: R5C_R2_PREFIX, ...result }), {
            status: 201,
            headers: { "content-type": "application/json" },
          }),
        );
        console.log(JSON.stringify({ r5cTag, path: url.pathname, status: 201, isColdIsolate }));
        return res;
      } catch (err: any) {
        const status = err?.code === "DUPLICATE_GENERATION" ? 409 : 500;
        const res = applyStagingHeaders(
          new Response(
            JSON.stringify({
              ok: false,
              code: err?.code ?? "SEED_FAILED",
              message: String(err?.message ?? err),
            }),
            { status, headers: { "content-type": "application/json" } },
          ),
        );
        console.log(JSON.stringify({ r5cTag, path: url.pathname, status, code: err?.code, isColdIsolate }));
        return res;
      }
    }

    if (url.pathname === "/__r5c/oauth-fixtures" && request.method === "GET") {
      const [validToken, expiredToken, revokedToken] = await Promise.all([
        hmacHex(env.R5C_STAGING_ACCESS_SECRET, "r5c-oauth-valid-v1"),
        hmacHex(env.R5C_STAGING_ACCESS_SECRET, "r5c-oauth-expired-v1"),
        hmacHex(env.R5C_STAGING_ACCESS_SECRET, "r5c-oauth-revoked-v1"),
      ]);
      const res = applyStagingHeaders(
        new Response(
          JSON.stringify({ validToken, expiredToken, revokedToken }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
      return res;
    }

    if (url.pathname === "/__r5c/meta" && request.method === "GET") {
      const ptr = await scopedR2.get("fallback/v2/active.json");
      const activePointer = ptr ? JSON.parse(dec.decode(new Uint8Array(await ptr.arrayBuffer()))) : null;
      return applyStagingHeaders(
        new Response(
          JSON.stringify({
            ok: true,
            prefix: R5C_R2_PREFIX,
            hasActivePointer: Boolean(activePointer),
            activeGeneration: activePointer?.generation ?? null,
            jobCount: 171,
            companyCount: 3,
            isColdIsolate,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      );
    }

    // 3. Route all real application requests through the real `createCloudflareWorker()`.
    const scenario = parseScenario(request.headers.get("x-r5c-scenario"));
    const coldCache = request.headers.get("x-r5c-cold-cache") === "1";
    const externalFetchCounter = { count: 0 };

    warmOAuthStore ??= createSyntheticOAuthStore(env.R5C_STAGING_ACCESS_SECRET, nowFn);

    let worker: ReturnType<typeof createCloudflareWorker>;
    if (coldCache || !warmWorker || warmScenario !== scenario) {
      worker = buildWorkerInstance(env, scenario, warmOAuthStore, externalFetchCounter, nowFn);
      if (!coldCache) {
        warmWorker = worker;
        warmScenario = scenario;
      }
    } else {
      worker = warmWorker;
    }

    const mappedEnv: WorkerEnv = {
      ASSETS: env.ASSETS,
      CATALOGUE_ARCHIVE: scopedR2,
      CATALOGUE_FALLBACK_CURSOR_SECRET: env.R5C_CURSOR_SECRET,
      CATALOGUE_ORIGIN_SECRET: env.R5C_ORIGIN_SECRET,
      VITE_PUBLIC_CATALOGUE_URL: SYNTHETIC_ORIGIN,
      CAREERRADAR_MCP_ENABLED: "true",
      CAREERRADAR_MCP_ORIGIN: url.origin,
      CAREERRADAR_CF_ENV: "staging",
    };

    const internalBefore = worker.getInternalCatalogueInvocations();
    const rawResponse = await worker.fetch(request, mappedEnv);
    const internalAfter = worker.getInternalCatalogueInvocations();
    const finalResponse = applyStagingHeaders(rawResponse);

    if (r5cTag) {
      console.log(
        JSON.stringify({
          r5cTag,
          scenario,
          coldCache,
          isColdIsolate,
          path: url.pathname,
          status: finalResponse.status,
          cache: finalResponse.headers.get("x-catalogue-cache"),
          fallback: finalResponse.headers.get("x-catalogue-fallback"),
          internalInvocations: internalAfter,
          internalInvocationsDelta: internalAfter - internalBefore,
          protocolInitialized: worker.isProtocolInitialized(),
          externalFetchCount: externalFetchCounter.count,
        }),
      );
    }

    return finalResponse;
  },
};
