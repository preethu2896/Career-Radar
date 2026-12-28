import { describe, expect, it, vi } from "vitest";
import {
  ACTIVE_POINTER_KEY,
  FallbackV2Error,
  GENERATION_PREFIX,
  MAX_COMPRESSED_BYTES,
  MAX_DECODED_BYTES,
  createInMemoryR2Bucket,
  createShardedFallbackV2Reader,
  decodeJsonBounded,
  gunzipBounded,
  gzipBytes,
  publishShardedFallbackV2,
  runPostCommitFallbackPublish,
  signFallbackCursor,
  validateFallbackV2Manifest,
  type FallbackV2ActivePointer,
  type FallbackV2Manifest,
} from "../server/catalogueFallbackV2.ts";
import { createCatalogueGateway } from "../server/catalogueGatewayCore.ts";
import { CatalogueUsageCircuitBreaker } from "../supabase/functions/_shared/catalogueOriginSecurity.ts";

const TEST_SECRET = "synthetic-fallback-cursor-secret-0123456789abcdef";
const BASE_NOW = Date.parse("2026-12-28T12:00:00.000Z");
const FRESH_CHECKED = new Date(BASE_NOW - 2 * 3_600_000).toISOString();
const EXPIRED_CHECKED = new Date(BASE_NOW - 80 * 3_600_000).toISOString();
const enc = new TextEncoder();
const dec = new TextDecoder();

function makeSyntheticFixture(jobCount: number, companyCount = Math.min(jobCount, 50)) {
  const companies = Array.from({ length: companyCount }, (_, i) => ({
    id: `comp-${i}`,
    name: `Company ${String(i).padStart(4, "0")}`,
    profilePath: `/companies/company-${i}`,
    logoUrl: `/company-logos/company-${i}.png`,
    city: i % 2 === 0 ? "Bengaluru" : "Mumbai",
    country: "India",
    industry: i % 3 === 0 ? "Software" : "Fintech",
    website: `https://company-${i}.example.com`,
    careerUrls: [`https://boards.greenhouse.io/company-${i}`],
    contact_email: `secret-hr-${i}@company-${i}.example.com`,
    summary: `Synthetic company ${i} hiring across engineering.`,
    addedAt: new Date(BASE_NOW - i * 3_600_000).toISOString(),
  }));

  const jobs = Array.from({ length: jobCount }, (_, i) => {
    const cid = `comp-${i % companyCount}`;
    return {
      id: `job-${String(i).padStart(5, "0")}`,
      company_id: cid,
      company_name: `Company ${String(i % companyCount).padStart(4, "0")}`,
      company_slug: `company-${i % companyCount}`,
      company_logo_url: `/company-logos/company-${i % companyCount}.png`,
      role_slug: `software-engineer-${i}`,
      title: `Software Engineer ${i}`,
      location: i % 2 === 0 ? "Bengaluru, India" : "Remote, India",
      work_mode: i % 3 === 0 ? "Remote" : "Hybrid",
      employment_type: "Full-time",
      accepts_freshers: i % 2 === 0 ? 1 : 0,
      skills: ["TypeScript", "SQL", "Cloud"],
      status: "OPEN",
      source_enabled: 1,
      published_at: new Date(BASE_NOW - (i + 1) * 60_000).toISOString(),
      last_checked_at: FRESH_CHECKED,
      source_url: `https://boards.greenhouse.io/company-${i % companyCount}/jobs/${i}`,
      application_url: `https://secret-apply.example.com/job/${i}`,
      contact_email: `recruiter-${i}@example.com`,
      resume: "private-resume-blob-ref",
      description: `Detailed role description for engineer ${i}. Apply via https://secret-apply.example.com/job/${i} or recruiter@example.com.`.repeat(4),
    };
  });

  return { jobs, companies };
}

async function publishFixture(
  jobCount = 60,
  generation = "gen-2026-12-28-001",
  nowMs = BASE_NOW,
) {
  const mem = createInMemoryR2Bucket();
  const fixture = makeSyntheticFixture(jobCount);
  const pub = await publishShardedFallbackV2({
    bucket: mem.bucket,
    generation,
    jobs: fixture.jobs,
    companies: fixture.companies,
    now: () => nowMs,
  });
  const reader = createShardedFallbackV2Reader({
    bucket: mem.bucket,
    cursorSecret: TEST_SECRET,
    now: () => nowMs,
  });
  return { mem, fixture, pub, reader };
}

describe("Phase R4B — Sharded V2 R2 Fallback Catalogue", () => {
  it("publishes, sanitizes, and reads listings, details, companies, counts, and facets", async () => {
    const { reader, pub } = await publishFixture(60);
    expect(pub.jobCount).toBe(60);

    const counts = await reader.read(new URL("https://x.test/api/catalogue?action=counts"));
    expect(counts.total).toBe(60);
    expect(counts.fallback).toBe(true);
    expect(counts.fallbackMode).toBe("emergency-limited");

    const facets = await reader.read(new URL("https://x.test/api/catalogue?action=facets"));
    expect(facets.total).toBe(60);

    const page1 = (await reader.read(
      new URL("https://x.test/api/catalogue?action=jobs&limit=24"),
    )) as any;
    expect(page1.rows).toHaveLength(24);
    expect(page1.nextCursor).toBeTruthy();

    // Verify protected links, emails, and private fields are completely absent
    const serialized = JSON.stringify(page1);
    expect(serialized).not.toContain("secret-apply.example.com");
    expect(serialized).not.toContain("recruiter-");
    expect(serialized).not.toContain("private-resume-blob-ref");
    expect(serialized).not.toContain("boards.greenhouse.io");
    expect(page1.rows[0].has_verified_source).toBe(true);
    expect(page1.rows[0].application_url).toBeUndefined();

    const page2 = (await reader.read(
      new URL(`https://x.test/api/catalogue?action=jobs&limit=24&cursor=${encodeURIComponent(page1.nextCursor)}`),
    )) as any;
    expect(page2.rows).toHaveLength(24);
    expect(page2.rows[0].id).not.toBe(page1.rows[0].id);

    const detail = (await reader.read(
      new URL("https://x.test/api/catalogue?action=job&id=job-00005"),
    )) as any;
    expect(detail.job?.id).toBe("job-00005");
    expect(detail.job?.description).toBeTruthy();
    expect(JSON.stringify(detail)).not.toContain("secret-apply.example.com");

    const bySlug = (await reader.read(
      new URL("https://x.test/api/catalogue?action=job&company=company-5&role=software-engineer-5"),
    )) as any;
    expect(bySlug.job?.id).toBe("job-00005");

    const company = (await reader.read(
      new URL("https://x.test/api/catalogue?action=company&id=comp-0"),
    )) as any;
    expect(company.company?.id).toBe("comp-0");
    expect(company.company?.hasCareerPortal).toBe(true);
    expect(JSON.stringify(company)).not.toContain("secret-hr-");
  });

  it("rejects missing, malformed, expired, unsupported-version, and cross-generation manifests", async () => {
    const emptyMem = createInMemoryR2Bucket();
    const emptyReader = createShardedFallbackV2Reader({
      bucket: emptyMem.bucket,
      cursorSecret: TEST_SECRET,
      now: () => BASE_NOW,
    });
    await expect(
      emptyReader.read(new URL("https://x.test/api/catalogue?action=jobs")),
    ).rejects.toMatchObject({ code: "MISSING_MANIFEST" });

    // Malformed active pointer JSON
    await emptyMem.bucket.put(ACTIVE_POINTER_KEY, enc.encode("{bad-json"));
    await expect(
      emptyReader.read(new URL("https://x.test/api/catalogue?action=jobs")),
    ).rejects.toMatchObject({ code: "INVALID_MANIFEST" });

    // Unsupported version
    await expect(
      validateFallbackV2Manifest({ version: 1 }, BASE_NOW),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_VERSION" });

    // Expired manifest
    const { mem, pub } = await publishFixture(10);
    const expiredReader = createShardedFallbackV2Reader({
      bucket: mem.bucket,
      cursorSecret: TEST_SECRET,
      now: () => BASE_NOW + 90 * 3_600_000,
    });
    await expect(
      expiredReader.read(new URL("https://x.test/api/catalogue?action=jobs")),
    ).rejects.toMatchObject({ code: "MANIFEST_EXPIRED" });

    // Cross-generation reference inside manifest
    const manRaw = JSON.parse(
      dec.decode(mem.store.get(pub.manifestKey)!.bytes),
    ) as FallbackV2Manifest;
    manRaw.detailShards[0]!.key = `${GENERATION_PREFIX}other-gen/details/0.json.gz`;
    await expect(validateFallbackV2Manifest(manRaw, BASE_NOW)).rejects.toMatchObject({
      code: "CROSS_GENERATION_REFERENCE",
    });
  });

  it("rejects duplicate IDs, missing shard, corrupted shard, checksum mismatch, and expired jobs", async () => {
    const mem = createInMemoryR2Bucket();
    const fixture = makeSyntheticFixture(5);
    await expect(
      publishShardedFallbackV2({
        bucket: mem.bucket,
        generation: "gen-dup-001",
        jobs: [fixture.jobs[0]!, fixture.jobs[0]!],
        companies: fixture.companies,
        now: () => BASE_NOW,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_ID" });

    // Publish with an expired job — must be excluded from fallback
    const expiredJob = { ...fixture.jobs[0]!, id: "job-expired", last_checked_at: EXPIRED_CHECKED };
    const pub = await publishShardedFallbackV2({
      bucket: mem.bucket,
      generation: "gen-fresh-001",
      jobs: [expiredJob, ...fixture.jobs],
      companies: fixture.companies,
      now: () => BASE_NOW,
    });
    expect(pub.jobCount).toBe(5);

    // Corrupted shard -> CHECKSUM_MISMATCH
    const shardKey = `${GENERATION_PREFIX}gen-fresh-001/listings/recent/0.json.gz`;
    mem.corruptObject(shardKey, enc.encode("not-gzip-bytes"));
    const reader = createShardedFallbackV2Reader({
      bucket: mem.bucket,
      cursorSecret: TEST_SECRET,
      now: () => BASE_NOW,
    });
    await expect(
      reader.read(new URL("https://x.test/api/catalogue?action=jobs")),
    ).rejects.toMatchObject({ code: "CHECKSUM_MISMATCH" });

    // Missing shard -> MISSING_SHARD
    mem.store.delete(shardKey);
    await expect(
      reader.read(new URL("https://x.test/api/catalogue?action=jobs")),
    ).rejects.toMatchObject({ code: "MISSING_SHARD" });
  });

  it("enforces bounded streaming decompression (oversized compressed, oversized decoded, gzip bomb, truncated, invalid JSON)", async () => {
    // Oversized compressed input rejected before decompression
    await expect(
      gunzipBounded(new Uint8Array(100), 50, MAX_DECODED_BYTES),
    ).rejects.toMatchObject({ code: "COMPRESSED_TOO_LARGE" });

    // Gzip bomb: tiny compressed payload expanding past decoded limit
    const repetitive = enc.encode("A".repeat(200_000));
    const bomb = await gzipBytes(repetitive);
    expect(bomb.byteLength).toBeLessThan(10_000);
    await expect(
      gunzipBounded(bomb, MAX_COMPRESSED_BYTES, 16_384),
    ).rejects.toMatchObject({ code: "DECODED_TOO_LARGE" });

    // Truncated stream
    await expect(
      gunzipBounded(bomb.slice(0, Math.floor(bomb.byteLength / 2))),
    ).rejects.toMatchObject({ code: "CORRUPTED_STREAM" });

    // Invalid JSON inside valid gzip
    const badJsonGz = await gzipBytes(enc.encode("{not-valid-json"));
    await expect(decodeJsonBounded(badJsonGz)).rejects.toMatchObject({
      code: "INVALID_JSON",
    });
  });

  it("rejects invalid, modified, cross-query, and stale-generation cursors", async () => {
    const { reader, pub } = await publishFixture(60, "gen-cursor-001");
    const page1 = (await reader.read(
      new URL("https://x.test/api/catalogue?action=jobs&limit=24"),
    )) as any;
    const validCursor = page1.nextCursor as string;

    // Invalid format
    await expect(
      reader.read(new URL("https://x.test/api/catalogue?action=jobs&limit=24&cursor=bad")),
    ).rejects.toMatchObject({ code: "INVALID_CURSOR" });

    // Modified signature/payload
    const tampered = validCursor.slice(0, -2) + (validCursor.endsWith("AA") ? "BB" : "AA");
    await expect(
      reader.read(
        new URL(`https://x.test/api/catalogue?action=jobs&limit=24&cursor=${encodeURIComponent(tampered)}`),
      ),
    ).rejects.toMatchObject({ code: "INVALID_CURSOR" });

    // Cross-query cursor (different sort)
    await expect(
      reader.read(
        new URL(`https://x.test/api/catalogue?action=jobs&limit=24&sort=posted&cursor=${encodeURIComponent(validCursor)}`),
      ),
    ).rejects.toMatchObject({ code: "INVALID_CURSOR" });

    // Stale generation cursor
    const staleCursor = await signFallbackCursor(
      {
        generation: "gen-old-000",
        action: "jobs",
        sort: "recent",
        limit: 24,
        page: 2,
        afterId: "job-00023",
        expiresAt: pub.expiresAt,
      },
      TEST_SECRET,
    );
    await expect(
      reader.read(
        new URL(`https://x.test/api/catalogue?action=jobs&limit=24&cursor=${encodeURIComponent(staleCursor)}`),
      ),
    ).rejects.toMatchObject({ code: "CURSOR_EXPIRED" });
  });

  it("handles failed object write, read-back failure, concurrent publication, and preserves previous generation", async () => {
    // 1. Publish initial valid generation
    const { mem, pub: pub1 } = await publishFixture(10, "gen-prev-001");
    const ptrBefore = JSON.parse(
      dec.decode(mem.store.get(ACTIVE_POINTER_KEY)!.bytes),
    ) as FallbackV2ActivePointer;
    expect(ptrBefore.generation).toBe("gen-prev-001");

    // 2. Failed write during second publish preserves previous active pointer
    const failWriteBucket = createInMemoryR2Bucket({
      onPut(key) {
        if (key.includes("gen-bad-write")) throw new Error("DISK_FULL");
      },
    });
    const fixture = makeSyntheticFixture(10);
    await expect(
      publishShardedFallbackV2({
        bucket: failWriteBucket.bucket,
        generation: "gen-bad-write",
        jobs: fixture.jobs,
        companies: fixture.companies,
        now: () => BASE_NOW,
      }),
    ).rejects.toThrow("DISK_FULL");

    // 3. Failed read-back verification aborts before manifest write / promotion
    let failOnce = true;
    const failReadBack = createInMemoryR2Bucket({
      onGet(key) {
        if (failOnce && key.includes("details/0.json.gz")) {
          failOnce = false;
          throw new Error("READBACK_IO");
        }
      },
    });
    await expect(
      publishShardedFallbackV2({
        bucket: failReadBack.bucket,
        generation: "gen-bad-rb",
        jobs: fixture.jobs,
        companies: fixture.companies,
        now: () => BASE_NOW,
      }),
    ).rejects.toThrow("READBACK_IO");
    expect(failReadBack.store.has(ACTIVE_POINTER_KEY)).toBe(false);

    // 4. Failed generation promotion (concurrent ETag change) -> CONCURRENT_PUBLICATION
    const origPut = mem.bucket.put.bind(mem.bucket);
    const racingBucket = {
      ...mem.bucket,
      async put(key: string, val: Uint8Array | string, opts?: any) {
        if (key === ACTIVE_POINTER_KEY) return null; // simulate ETag mismatch
        return origPut(key, val, opts);
      },
    };
    await expect(
      publishShardedFallbackV2({
        bucket: racingBucket,
        generation: "gen-race-002",
        jobs: fixture.jobs,
        companies: fixture.companies,
        now: () => BASE_NOW,
      }),
    ).rejects.toMatchObject({ code: "CONCURRENT_PUBLICATION" });

    // Previous active generation MUST remain intact
    const ptrAfter = JSON.parse(
      dec.decode(mem.store.get(ACTIVE_POINTER_KEY)!.bytes),
    ) as FallbackV2ActivePointer;
    expect(ptrAfter.generation).toBe(pub1.generation);
  });

  it("reports post-commit publication failures truthfully as committed_incomplete", async () => {
    const res = await runPostCommitFallbackPublish({
      publish: async () => {
        throw new FallbackV2Error("WRITE_FAILED", "R2 put timed out", 503);
      },
    });
    expect(res).toEqual({
      outcome: "committed_incomplete",
      code: "WRITE_FAILED",
      error: "R2 put timed out",
    });
  });

  it("returns EMERGENCY_FALLBACK_LIMITED (503, Retry-After, no-store) through gateway for unsupported filters", async () => {
    const { reader } = await publishFixture(30);
    const gateway = createCatalogueGateway({
      fetcher: vi.fn(async () => new Response("down", { status: 503 })),
      fallback: (url) => reader.read(url),
      requireOriginSecret: true,
      now: () => BASE_NOW,
    });
    const env = {
      VITE_PUBLIC_CATALOGUE_URL: "https://mock.supabase.co/functions/v1/catalogue",
      CATALOGUE_ORIGIN_SECRET: "synthetic-origin-secret",
    };

    // Unfiltered browse succeeds from sharded V2 fallback
    const okRes = await gateway(
      new Request("https://careerradar.example/api/catalogue?action=jobs&limit=24"),
      env,
      "203.0.113.10",
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("x-catalogue-cache")).toBe("FALLBACK");
    expect(okRes.headers.get("x-catalogue-fallback")).toBe("sharded-v2");

    // Filtered search returns truthful EMERGENCY_FALLBACK_LIMITED
    const limitedRes = await gateway(
      new Request("https://careerradar.example/api/catalogue?action=jobs&query=typescript"),
      env,
      "203.0.113.10",
    );
    expect(limitedRes.status).toBe(503);
    expect(limitedRes.headers.get("cache-control")).toBe("no-store");
    expect(limitedRes.headers.get("retry-after")).toBe("300");
    expect(limitedRes.headers.get("x-catalogue-cache")).toBe("FALLBACK_LIMITED");
    const body = await limitedRes.json();
    expect(body.code).toBe("EMERGENCY_FALLBACK_LIMITED");

    // Circuit breaker checked BEFORE fallback/cache hits
    const breaker = new CatalogueUsageCircuitBreaker(
      async () => {
        throw new Error("EVIDENCE_UNAVAILABLE");
      },
      { expectedMonth: () => "2026-12", now: () => BASE_NOW },
    );
    const breakerGateway = createCatalogueGateway({
      fetcher: vi.fn(async () => new Response("ok", { status: 200 })),
      fallback: (url) => reader.read(url),
      usageBreaker: breaker,
      now: () => BASE_NOW,
    });
    const blocked = await breakerGateway(
      new Request("https://careerradar.example/api/catalogue?action=jobs"),
      env,
      "203.0.113.11",
    );
    expect(blocked.status).toBe(503);
    expect((await blocked.json()).code).toBe("CATALOGUE_READS_BLOCKED");

    // No valid fallback -> truthful 503
    const noFbGateway = createCatalogueGateway({
      fetcher: vi.fn(async () => new Response("down", { status: 503 })),
      fallback: async () => {
        throw new FallbackV2Error("MISSING_MANIFEST", "none", 503);
      },
      now: () => BASE_NOW,
    });
    const unavailable = await noFbGateway(
      new Request("https://careerradar.example/api/catalogue?action=jobs"),
      env,
      "203.0.113.12",
    );
    expect(unavailable.status).toBe(503);
  });

  it("benchmarks monolithic vs sharded V2 at 171, 300, and 5,000 synthetic jobs", async () => {
    const results: Array<Record<string, unknown>> = [];
    for (const count of [171, 300, 5_000]) {
      const fixture = makeSyntheticFixture(count);
      const monoRaw = enc.encode(JSON.stringify(fixture));
      const monoGz = await gzipBytes(monoRaw);

      const mem = createInMemoryR2Bucket();
      const pub = await publishShardedFallbackV2({
        bucket: mem.bucket,
        generation: `gen-bench-${count}`,
        jobs: fixture.jobs,
        companies: fixture.companies,
        now: () => BASE_NOW,
        verifyReadBack: false,
      });

      const manifestBytes = mem.store.get(pub.manifestKey)!.bytes.byteLength;
      let maxShardCompressed = 0;
      for (const [k, v] of mem.store.entries()) {
        if (k.endsWith(".json.gz") && v.bytes.byteLength > maxShardCompressed) {
          maxShardCompressed = v.bytes.byteLength;
        }
      }

      const reader = createShardedFallbackV2Reader({
        bucket: mem.bucket,
        cursorSecret: TEST_SECRET,
        now: () => BASE_NOW,
      });

      const t0 = performance.now();
      const p1 = (await reader.read(
        new URL("https://x.test/api/catalogue?action=jobs&limit=24"),
      )) as any;
      const coldListingMs = +(performance.now() - t0).toFixed(2);
      const coldListingReads = reader.getStats().objectReads;

      const t1 = performance.now();
      await reader.read(new URL("https://x.test/api/catalogue?action=jobs&limit=24"));
      const warmListingMs = +(performance.now() - t1).toFixed(2);
      const warmListingReads = reader.getStats().objectReads - coldListingReads;

      reader.resetObjectReads();
      if (p1.nextCursor) {
        await reader.read(
          new URL(`https://x.test/api/catalogue?action=jobs&limit=24&cursor=${encodeURIComponent(p1.nextCursor)}`),
        );
      }
      const paginationReads = reader.getStats().objectReads;

      reader.resetObjectReads();
      await reader.read(new URL("https://x.test/api/catalogue?action=job&id=job-00010"));
      const detailReads = reader.getStats().objectReads;

      reader.resetObjectReads();
      await reader.read(new URL("https://x.test/api/catalogue?action=company&id=comp-0"));
      const companyReads = reader.getStats().objectReads;

      results.push({
        jobs: count,
        manifestBytes,
        objects: pub.objectCount,
        monoDecodedBytes: monoRaw.byteLength,
        monoCompressedBytes: monoGz.byteLength,
        shardedTotalDecodedBytes: pub.totalDecodedBytes,
        shardedTotalCompressedBytes: pub.totalCompressedBytes,
        maxShardCompressedBytes: maxShardCompressed,
        coldListingReads,
        warmListingReads,
        paginationReads,
        detailReads,
        companyReads,
        coldListingMs,
        warmListingMs,
      });

      expect(maxShardCompressed).toBeLessThan(MAX_COMPRESSED_BYTES);
      expect(detailReads).toBeLessThanOrEqual(4); // pointer + (cached manifest) + bucket + 1 detail shard
      expect(coldListingReads).toBeLessThanOrEqual(3); // pointer + manifest + 1 listing shard
    }
    console.log("R4B_BENCHMARKS=" + JSON.stringify(results));
  }, 60_000);
});
