import { describe, expect, it, vi } from "vitest";
import {
  ACTIVE_POINTER_KEY,
  GENERATION_PREFIX,
  createInMemoryR2Bucket,
  createShardedFallbackV2Reader,
  publishShardedFallbackV2,
  type FallbackV2ActivePointer,
} from "../server/catalogueFallbackV2.ts";
import { createSupabaseOAuthStore } from "../server/assistantEdgeProtocol.ts";
import { createCloudflareWorker, type WorkerEnv } from "../server/cloudflareWorker.ts";
import {
  BoundedOriginRateLimiter,
  normalizeClientIpBucket,
} from "../supabase/functions/_shared/catalogueOriginSecurity.ts";

const BASE_NOW = Date.parse("2026-12-28T12:00:00.000Z");
const TEST_SECRET = "r5b-closure-cursor-secret-0123456789abcdef";
const dec = new TextDecoder();

function makeFixture(tag = "a") {
  return {
    jobs: [
      {
        id: `job-${tag}-1`,
        company_id: "comp-1",
        company_name: "Acme Closure",
        company_slug: "acme-closure",
        role_slug: `role-${tag}`,
        title: `Engineer ${tag}`,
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
        name: "Acme Closure",
        profilePath: "/companies/acme-closure",
        careerUrls: ["https://boards.greenhouse.io/acme"],
      },
    ],
  };
}

describe("Phase R5B Final Closure Verification", () => {
  it("verifies createSupabaseOAuthStore RPC contract, fail-closed config, errors, and malformed JSON", async () => {
    const missing = createSupabaseOAuthStore({
      supabaseUrl: undefined,
      supabaseAnonKey: undefined,
    });
    await expect(missing.call("validate", { token: "x" })).rejects.toThrow(
      "OAUTH_BACKEND_NOT_CONFIGURED",
    );

    const badHost = createSupabaseOAuthStore({
      supabaseUrl: "https://evil.example.com",
      supabaseAnonKey: "anon",
    });
    await expect(badHost.call("validate", { token: "x" })).rejects.toThrow(
      "INVALID_ACCOUNT_BACKEND",
    );

    const calls: Array<{ url: string; init: RequestInit }> = [];
    const okStore = createSupabaseOAuthStore({
      supabaseUrl: "https://mock.supabase.co",
      supabaseAnonKey: "anon-key-synthetic",
      fetcher: vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), init: init ?? {} });
        return new Response(JSON.stringify({ ok: true, client_id: "c1" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }) as typeof fetch,
    });
    const res = await okStore.call("exchange", { code: "c", resource: "https://x/mcp" }, "tok-1");
    expect(res).toEqual({ ok: true, client_id: "c1" });
    expect(calls[0]!.url).toBe("https://mock.supabase.co/rest/v1/rpc/mcp_oauth");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      p_action: "exchange",
      p_input: { code: "c", resource: "https://x/mcp" },
    });
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBe("Bearer tok-1");

    const failStore = createSupabaseOAuthStore({
      supabaseUrl: "https://mock.supabase.co",
      supabaseAnonKey: "anon-key-synthetic",
      fetcher: vi.fn(async () => new Response("err", { status: 503 })) as typeof fetch,
    });
    await expect(failStore.call("validate", { token: "x" })).rejects.toThrow(
      "ACCOUNT_BACKEND_UNAVAILABLE",
    );

    const badJsonStore = createSupabaseOAuthStore({
      supabaseUrl: "https://mock.supabase.co",
      supabaseAnonKey: "anon-key-synthetic",
      fetcher: vi.fn(async () => new Response("{bad-json", { status: 200 })) as typeof fetch,
    });
    await expect(badJsonStore.call("validate", { token: "x" })).rejects.toThrow();
  });

  it("verifies full R2 publication concurrency matrix (first-publish, different gens, same-gen diff content, interrupted/partial isolation)", async () => {
    // 1. Concurrent first publication with different generations (deterministic barrier so both see active.json missing)
    const mem1 = createInMemoryR2Bucket();
    let headWaiters = 0;
    let releaseHeads!: () => void;
    const headGate = new Promise<void>((r) => {
      releaseHeads = r;
    });
    const barrierBucket = {
      ...mem1.bucket,
      async head(key: string) {
        const res = await mem1.bucket.head(key);
        if (key === ACTIVE_POINTER_KEY) {
          headWaiters++;
          if (headWaiters === 2) releaseHeads();
          else await headGate;
        }
        return res;
      },
    };
    const fA = makeFixture("a");
    const fB = makeFixture("b");
    const firstRace = await Promise.allSettled([
      publishShardedFallbackV2({
        bucket: barrierBucket,
        generation: "gen-first-a",
        jobs: fA.jobs,
        companies: fA.companies,
        now: () => BASE_NOW,
      }),
      publishShardedFallbackV2({
        bucket: barrierBucket,
        generation: "gen-first-b",
        jobs: fB.jobs,
        companies: fB.companies,
        now: () => BASE_NOW,
      }),
    ]);
    const won = firstRace.filter((r) => r.status === "fulfilled");
    const lost = firstRace.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect(lost[0]!.reason.code).toBe("CONCURRENT_PUBLICATION");

    const activePtr1 = JSON.parse(
      dec.decode(mem1.store.get(ACTIVE_POINTER_KEY)!.bytes),
    ) as FallbackV2ActivePointer;
    expect(activePtr1.generation).toBe((won[0] as PromiseFulfilledResult<any>).value.generation);

    // 2. Same-generation publishers with DIFFERENT shard content -> immutable shard protects winner
    const mem2 = createInMemoryR2Bucket();
    const sameGenRace = await Promise.allSettled([
      publishShardedFallbackV2({
        bucket: mem2.bucket,
        generation: "gen-same-diff",
        jobs: fA.jobs,
        companies: fA.companies,
        now: () => BASE_NOW,
      }),
      publishShardedFallbackV2({
        bucket: mem2.bucket,
        generation: "gen-same-diff",
        jobs: fB.jobs,
        companies: fB.companies,
        now: () => BASE_NOW,
      }),
    ]);
    expect(sameGenRace.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      (sameGenRace.filter((r) => r.status === "rejected")[0] as PromiseRejectedResult).reason.code,
    ).toBe("DUPLICATE_GENERATION");

    // 3. Interrupted / partial generation leaves active reader isolated on previous valid generation
    let aborted = false;
    const interruptedBucket = {
      ...mem1.bucket,
      async put(key: string, value: Uint8Array | string, opts?: any) {
        if (key === `${GENERATION_PREFIX}gen-partial/manifest.json`) {
          aborted = true;
          throw new Error("INTERRUPTED_BEFORE_MANIFEST");
        }
        return mem1.bucket.put(key, value, opts);
      },
    };
    await expect(
      publishShardedFallbackV2({
        bucket: interruptedBucket,
        generation: "gen-partial",
        jobs: fB.jobs,
        companies: fB.companies,
        now: () => BASE_NOW,
      }),
    ).rejects.toThrow("INTERRUPTED_BEFORE_MANIFEST");
    expect(aborted).toBe(true);

    const reader = createShardedFallbackV2Reader({
      bucket: mem1.bucket,
      cursorSecret: TEST_SECRET,
      now: () => BASE_NOW,
    });
    const counts = (await reader.read(new URL("https://x.test/api/catalogue?action=counts"))) as any;
    expect(counts.generation).toBe(activePtr1.generation);
  });

  it("defaults requireUsageEvidence to true in staging and production even when flag is omitted", async () => {
    const worker = createCloudflareWorker({
      gatewayDeps: { fetcher: vi.fn(async () => new Response("ok", { status: 200 })) },
    });
    for (const envName of ["staging", "production"] as const) {
      const env: WorkerEnv = {
        ASSETS: { fetch: vi.fn(async () => new Response("nf", { status: 404 })) as typeof fetch },
        VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
        CAREERRADAR_CF_ENV: envName,
      };
      const res = await worker.fetch(new Request("https://x.test/api/catalogue?action=jobs"), env);
      expect(res.status).toBe(503);
      expect((await res.json()).code).toBe("CATALOGUE_READS_BLOCKED");
    }
  });

  it("verifies IPv4-mapped IPv6 normalization, IPv6 /64 bucketing, and expiry-first bounded limiter", () => {
    expect(normalizeClientIpBucket("::ffff:192.0.2.1")).toBe("192.0.2.1");
    expect(normalizeClientIpBucket("192.0.2.1")).toBe("192.0.2.1");
    expect(normalizeClientIpBucket("2001:db8:abcd:0012::1")).toBe(
      normalizeClientIpBucket("2001:0db8:abcd:12:ffff::99"),
    );
    expect(normalizeClientIpBucket("2001:db8:abcd:0012::1")).not.toBe(
      normalizeClientIpBucket("2001:db8:abcd:0013::1"),
    );

    const limiter = new BoundedOriginRateLimiter(2, 60_000, 2);
    expect(limiter.check("203.0.113.1", BASE_NOW, true).allowed).toBe(true);
    expect(limiter.check("203.0.113.2", BASE_NOW, true).allowed).toBe(true);
    // Capacity exhausted -> fail closed (does NOT wipe active buckets!)
    const full = limiter.check("203.0.113.3", BASE_NOW, true);
    expect(full.allowed).toBe(false);
    expect(full.reason).toBe("CAPACITY_EXHAUSTED");
    // After window expiry -> expiry-first pruning frees capacity
    expect(limiter.check("203.0.113.3", BASE_NOW + 61_000, true).allowed).toBe(true);
  });
});
