import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  BoundedOriginRateLimiter,
  CatalogueUsageCircuitBreaker,
  ORIGIN_RATE_LIMIT_MAX_BUCKETS,
  constantTimeEqual,
  normalizeClientIpBucket,
  validateDecemberBrowsePolicy,
  verifyOriginSecret,
  type DecemberBrowsePolicy,
} from "../supabase/functions/_shared/catalogueOriginSecurity.js";
import {
  PublicCatalogueFlights,
  publicCatalogueCacheAge,
  publicCatalogueCacheKey,
} from "../supabase/functions/_shared/catalogueResponseCache.js";
import { publicCatalogueView } from "../supabase/functions/_shared/catalogueVisibility.js";
import {
  HISTORICAL_PARTIAL_READS,
  HISTORICAL_PARTIAL_REQUEST_ID,
  type UsageEvidenceSnapshot,
} from "../supabase/functions/_shared/day1RecoveryControl.js";

const loadJson = (p: string) => JSON.parse(readFileSync(p, "utf8"));

const baseEvidence = (overrides: Partial<UsageEvidenceSnapshot> = {}): UsageEvidenceSnapshot => ({
  month: "2026-12",
  rowsRead: 8581,
  cap: 500_000_000,
  incomplete: true,
  partialEventCount: 1,
  partialEvents: [
    {
      requestId: HISTORICAL_PARTIAL_REQUEST_ID,
      action: "day1_manual",
      rowsRead: HISTORICAL_PARTIAL_READS,
      at: "2026-12-04T09:50:00Z",
    },
  ],
  truncated: false,
  ...overrides,
});

describe("DBOPT-08 origin authentication & constant-time compare", () => {
  it("fails closed when missing/unconfigured and supports current + next rotation secrets", () => {
    expect(constantTimeEqual("abc", "abc")).toBe(true);
    expect(constantTimeEqual("abc", "abd")).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);

    expect(verifyOriginSecret("any", {})).toEqual({
      ok: false,
      reason: "NOT_CONFIGURED",
    });
    expect(
      verifyOriginSecret(undefined, { current: "cur-secret-123" }),
    ).toEqual({ ok: false, reason: "MISSING_SECRET" });
    expect(
      verifyOriginSecret("wrong-secret", { current: "cur-secret-123", next: "next-secret-456" }),
    ).toEqual({ ok: false, reason: "INVALID_SECRET" });
    expect(
      verifyOriginSecret("cur-secret-123", { current: "cur-secret-123", next: "next-secret-456" }),
    ).toEqual({ ok: true });
    expect(
      verifyOriginSecret("next-secret-456", { current: "cur-secret-123", next: "next-secret-456" }),
    ).toEqual({ ok: true });
  });
});

describe("DBOPT-08 canonical cache keys & duplicate param rejection", () => {
  it("produces identical keys across param order, case, bangalore/bengaluru, and offset=0", () => {
    const k1 = publicCatalogueCacheKey(
      new URL("https://example.com/api/catalogue?action=jobs&query=React&location=Bangalore&offset=0"),
    );
    const k2 = publicCatalogueCacheKey(
      new URL("https://example.com/api/catalogue?location=bengaluru&query=react&action=jobs"),
    );
    expect(k1).toBe(k2);
    expect(k1).not.toBeNull();
  });

  it("rejects duplicate keys, unknown actions, and private access checks from shared cache", () => {
    expect(
      publicCatalogueCacheKey(new URL("https://example.com/api/catalogue?action=jobs&query=a&query=b")),
    ).toBeNull();
    expect(
      publicCatalogueCacheKey(new URL("https://example.com/api/catalogue?action=access&id=1")),
    ).toBeNull();
    expect(
      publicCatalogueCacheKey(new URL("https://example.com/api/catalogue?action=unknown")),
    ).toBeNull();
  });

  it("keeps distinct meaningful filters separate and bounds cache age by 72h freshness", () => {
    const a = publicCatalogueCacheKey(new URL("https://example.com/api/catalogue?action=jobs&workMode=remote"));
    const b = publicCatalogueCacheKey(new URL("https://example.com/api/catalogue?action=jobs&workMode=onsite"));
    expect(a).not.toBe(b);

    const now = Date.parse("2026-12-28T12:00:00Z");
    const staleAge = publicCatalogueCacheAge(
      "jobs",
      { rows: [{ status: "OPEN", last_checked_at: "2026-12-24T00:00:00Z" }] },
      now,
    );
    expect(staleAge).toBe(0);
    const freshAge = publicCatalogueCacheAge(
      "jobs",
      { rows: [{ status: "OPEN", last_checked_at: "2026-12-28T11:00:00Z" }] },
      now,
    );
    expect(freshAge).toBeGreaterThan(0);
    expect(freshAge).toBeLessThanOrEqual(43200000);
  });
});

describe("DBOPT-08 IPv4/IPv6 /64 normalization & bounded rate limiter", () => {
  it("normalizes IPv4, IPv4-mapped IPv6, and IPv6 /64 prefixes", () => {
    expect(normalizeClientIpBucket("192.0.2.10")).toBe("192.0.2.10");
    expect(normalizeClientIpBucket("::ffff:192.0.2.10")).toBe("192.0.2.10");
    expect(normalizeClientIpBucket("2001:db8:abcd:0012::1")).toBe("2001:0db8:abcd:0012::/64");
    expect(normalizeClientIpBucket("2001:db8:abcd:12:ffff:ffff:ffff:ffff")).toBe("2001:0db8:abcd:0012::/64");
    expect(normalizeClientIpBucket("not-an-ip")).toBe("unknown");
  });

  it("enforces 120/min limit, cleans expired buckets first, and fails closed at 2048 active buckets", () => {
    const rl = new BoundedOriginRateLimiter(2, 60_000, 2);
    expect(rl.check("1.1.1.1", 1000).allowed).toBe(true);
    expect(rl.check("1.1.1.1", 1000).allowed).toBe(true);
    expect(rl.check("1.1.1.1", 1000)).toMatchObject({ allowed: false, reason: "RATE_LIMITED" });
    expect(rl.check("2.2.2.2", 1000).allowed).toBe(true);
    // At capacity with both buckets still active -> MUST fail closed (never clear active buckets).
    expect(rl.check("3.3.3.3", 1000)).toMatchObject({ allowed: false, reason: "CAPACITY_EXHAUSTED" });
    expect(rl.size).toBe(2);
    // After expiry window, expired buckets prune and new client succeeds.
    expect(rl.check("3.3.3.3", 62_000).allowed).toBe(true);
    expect(ORIGIN_RATE_LIMIT_MAX_BUCKETS).toBe(2048);
  });

  it("coalesces simultaneous identical requests and cleans up failed flights", async () => {
    const flights = new PublicCatalogueFlights<string>();
    let runs = 0;
    const [a, b] = await Promise.all([
      flights.run("k1", async () => {
        runs++;
        await new Promise((r) => setTimeout(r, 10));
        return "ok";
      }),
      flights.run("k1", async () => {
        runs++;
        return "second";
      }),
    ]);
    expect(runs).toBe(1);
    expect([a, b]).toEqual(["ok", "ok"]);

    await expect(flights.run("k2", async () => { throw Error("boom"); })).rejects.toThrow("boom");
    // Failed flight must NOT stay cached.
    await expect(flights.run("k2", async () => "recovered")).resolves.toBe("recovered");
  });
});

describe("DBOPT-08 usage circuit breaker & disabled December browsing policy", () => {
  it("coalesces concurrent refreshes, respects backoff, and fails closed on ceiling/unexpected partial", async () => {
    let now = 1_000_000;
    const fetcher = vi.fn().mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return baseEvidence({ rowsRead: 1000, incomplete: false, partialEventCount: 0, partialEvents: [] });
    });
    const cb = new CatalogueUsageCircuitBreaker(fetcher, {
      expectedMonth: () => "2026-12",
      now: () => now,
      allowHistoricalPartial: true,
    });
    const [s1, s2] = await Promise.all([cb.check(), cb.check()]);
    expect(s1.allowed).toBe(true);
    expect(s2.allowed).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Ceiling reached -> fails closed.
    const ceilingCb = new CatalogueUsageCircuitBreaker(
      vi.fn().mockResolvedValue(
        baseEvidence({ rowsRead: 125_000_000, incomplete: false, partialEventCount: 0, partialEvents: [] }),
      ),
      { expectedMonth: () => "2026-12", now: () => now },
    );
    expect((await ceilingCb.check()).allowed).toBe(false);
    // Backoff prevents immediate retry storm.
    expect((await ceilingCb.check()).reason).toBe("CIRCUIT_BACKOFF");
  });

  it("keeps December public browsing policy disabled and rejects expiry/threshold/unexpected partials", () => {
    const policy = loadJson("catalogue/december-public-browse-policy.json") as DecemberBrowsePolicy;
    expect(policy.enabled).toBe(false);
    expect(policy.month).toBe("2026-12");
    expect(policy.expiresAt).toBe("2027-01-01T00:00:00Z");
    expect(policy.monthlyThresholdReads).toBe(50_000_000);
    expect(policy.planningMarginReads).toBe(50_000);
    expect(
      validateDecemberBrowsePolicy(policy, baseEvidence(), "2026-12-28T12:00:00Z"),
    ).toEqual({ allowed: false, reason: "POLICY_DISABLED" });

    const enabled = { ...policy, enabled: true };
    expect(
      validateDecemberBrowsePolicy(enabled, baseEvidence(), "2026-12-28T12:00:00Z"),
    ).toEqual({ allowed: true });
    expect(
      validateDecemberBrowsePolicy(enabled, baseEvidence(), "2027-01-01T00:00:00Z"),
    ).toEqual({ allowed: false, reason: "POLICY_EXPIRED" });
    expect(
      validateDecemberBrowsePolicy(enabled, baseEvidence({ rowsRead: 49_950_000 }), "2026-12-28T12:00:00Z"),
    ).toEqual({ allowed: false, reason: "THRESHOLD_EXCEEDED" });
    expect(
      validateDecemberBrowsePolicy(
        enabled,
        baseEvidence({
          partialEventCount: 1,
          partialEvents: [{ requestId: "unexpected-id", action: "jobs", rowsRead: 1, at: "2026-12-10T00:00:00Z" }],
        }),
        "2026-12-28T12:00:00Z",
      ),
    ).toEqual({ allowed: false, reason: "UNEXPECTED_PARTIAL_EVENT" });
  });

  it("redacts protected application links in public view", () => {
    const res = publicCatalogueView({
      rows: [{ id: "j1", application_url: "https://secret.example", source_url: "https://secret2.example" }],
      total: 1,
    });
    expect(res.rows[0].application_url).toBeNull();
    expect(res.rows[0].source_url).toBeNull();
  });
});
