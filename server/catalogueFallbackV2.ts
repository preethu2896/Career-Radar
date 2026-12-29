/**
 * Sharded V2 Private R2 Fallback Catalogue (Reconstructed Phase R4B, 2026-12-28).
 *
 * - Zero Node-only imports; Web Standard APIs only (DecompressionStream, CompressionStream,
 *   crypto.subtle, TextEncoder/TextDecoder). Runs in Cloudflare Workers, Deno, and Node 24.
 * - Private R2 objects only — never exposes bucket URLs, archive URLs, or credentials.
 * - Strict bounded streaming decompression to reject gzip bombs and oversized payloads.
 * - Explicit public-field allowlists + double sanitization (publish-time & read-time).
 * - HMAC-SHA256 signed cursors bound to generation, query identity, page, and expiry.
 * - Limited emergency browsing mode (EMERGENCY_FALLBACK_LIMITED) for unsupported filters.
 * - Preserves previous valid generation on any publication/read-back/promotion failure.
 */

import { publicCatalogueView } from "../supabase/functions/_shared/catalogueVisibility.ts";

export const FALLBACK_V2_VERSION = 2;
export const FRESHNESS_WINDOW_MS = 72 * 3_600_000;
export const MAX_FALLBACK_JOBS = 5_000;
export const MAX_FALLBACK_COMPANIES = 2_000;
export const MAX_COMPRESSED_BYTES = 10_000_000;
export const MAX_DECODED_BYTES = 8_000_000;
export const MAX_LEGACY_CHUNKS = 32;
export const MAX_MANIFEST_BYTES = 512_000;
export const LISTING_SHARD_SIZE = 250;
export const DETAIL_SHARD_SIZE = 100;
export const COMPANY_SHARD_SIZE = 200;
export const LOOKUP_BUCKET_COUNT = 32;
export const DEFAULT_SHARD_CACHE_MAX_ENTRIES = 16;
export const DEFAULT_SHARD_CACHE_MAX_BYTES = 4 * 1024 * 1024;
export const MIN_CURSOR_SECRET_LENGTH = 32;
export const MAX_CURSOR_PAGES = 20;
export const DEFAULT_PAGE_LIMIT = 24;
export const ACTIVE_POINTER_KEY = "fallback/v2/active.json";
export const GENERATION_PREFIX = "fallback/v2/generations/";

const SUPPORTED_JOB_SORTS = ["recent", "posted", "company"] as const;
export type SupportedJobSort = (typeof SUPPORTED_JOB_SORTS)[number];
const SUPPORTED_COMPANY_SORTS = ["added", "name"] as const;
export type SupportedCompanySort = (typeof SUPPORTED_COMPANY_SORTS)[number];

export const EMERGENCY_UNSUPPORTED_JOB_FILTERS = [
  "query",
  "company",
  "companyId",
  "location",
  "workMode",
  "experience",
  "posted",
] as const;

export const PUBLIC_JOB_LISTING_FIELDS = [
  "id",
  "company_id",
  "company_name",
  "company_slug",
  "company_logo_url",
  "role_slug",
  "title",
  "location",
  "work_mode",
  "employment_type",
  "accepts_freshers",
  "skills",
  "status",
  "source_enabled",
  "published_at",
  "last_checked_at",
  "has_verified_source",
] as const;

export const PUBLIC_JOB_DETAIL_FIELDS = [
  ...PUBLIC_JOB_LISTING_FIELDS,
  "description",
  "salary",
  "department",
  "team",
] as const;

export const PUBLIC_COMPANY_FIELDS = [
  "id",
  "name",
  "profilePath",
  "logoUrl",
  "city",
  "country",
  "industry",
  "website",
  "summary",
  "addedAt",
  "hasCareerPortal",
  "openJobsCount",
] as const;

export class FallbackV2Error extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryAfter?: number;

  constructor(
    code: string,
    message: string,
    status = 503,
    retryAfter?: number,
  ) {
    super(message);
    this.name = "FallbackV2Error";
    this.code = code;
    this.status = status;
    if (retryAfter !== undefined) this.retryAfter = retryAfter;
  }
}

export type R2PutOptions = {
  contentType?: string;
  onlyIf?: {
    etagMatches?: string;
    etagDoesNotMatch?: string;
  };
};

export type R2FallbackObject = {
  key: string;
  size: number;
  etag: string;
  arrayBuffer: () => Promise<ArrayBuffer>;
  body: ReadableStream<Uint8Array>;
};

export type R2FallbackBucket = {
  get: (key: string) => Promise<R2FallbackObject | null>;
  head: (key: string) => Promise<{ size: number; etag: string } | null>;
  put: (
    key: string,
    value: Uint8Array | string,
    options?: R2PutOptions,
  ) => Promise<{ etag: string; size: number } | null>;
};

export type FallbackShardRef = {
  key: string;
  count: number;
  compressedBytes: number;
  decodedBytes: number;
  sha256: string;
};

export type FallbackV2Manifest = {
  version: 2;
  generation: string;
  createdAt: string;
  expiresAt: string;
  jobCount: number;
  companyCount: number;
  mode: "emergency-limited";
  listingShardSize: number;
  detailShardSize: number;
  companyShardSize: number;
  lookupBucketCount: number;
  sorts: Record<SupportedJobSort, FallbackShardRef[]>;
  companySorts: Record<SupportedCompanySort, FallbackShardRef[]>;
  detailShards: FallbackShardRef[];
  jobIdBuckets: FallbackShardRef[];
  jobSlugBuckets: FallbackShardRef[];
  companyLookupBuckets: FallbackShardRef[];
  facets: {
    total: number;
    companies: Array<[string, number]>;
    featured: Array<{
      id: string;
      name: string;
      count: number;
      location: string | null;
      logoUrl: string | null;
    }>;
    locations: string[];
    remoteTotal: number;
  };
  companyFacets: {
    total: number;
    added: number;
    industries: string[];
    locations: string[];
  };
  totalCompressedBytes: number;
  totalDecodedBytes: number;
  manifestIntegrity: string;
};

export type FallbackV2ActivePointer = {
  version: 2;
  generation: string;
  manifestKey: string;
  manifestSha256: string;
  promotedAt: string;
  expiresAt: string;
};

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  const base64 = mod === 0 ? padded : padded + "=".repeat(4 - mod);
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const HEX_LUT = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const input =
    bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
      ? (bytes as Uint8Array<ArrayBuffer>)
      : new Uint8Array(bytes);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", input));
  let hex = "";
  for (let i = 0; i < digest.length; i++) hex += HEX_LUT[digest[i]!]!;
  return hex;
}

export function deterministicBucket(value: string, bucketCount: number): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % bucketCount;
}

export async function readBoundedStream(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
  errorCode = "PAYLOAD_TOO_LARGE",
): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("LIMIT_EXCEEDED").catch(() => {});
        throw new FallbackV2Error(
          errorCode,
          `Stream exceeded ${maxBytes} byte limit`,
          503,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

export async function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes);
  const stream = new Blob([copy])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return readBoundedStream(stream, MAX_COMPRESSED_BYTES, "COMPRESSED_TOO_LARGE");
}

export async function gunzipBounded(
  compressed: Uint8Array,
  maxCompressedBytes = MAX_COMPRESSED_BYTES,
  maxDecodedBytes = MAX_DECODED_BYTES,
): Promise<Uint8Array> {
  if (compressed.byteLength === 0) {
    throw new FallbackV2Error("CORRUPTED_STREAM", "Empty compressed payload", 503);
  }
  if (compressed.byteLength > maxCompressedBytes) {
    throw new FallbackV2Error(
      "COMPRESSED_TOO_LARGE",
      `Compressed payload exceeds ${maxCompressedBytes} bytes`,
      503,
    );
  }
  try {
    const input =
      compressed.byteOffset === 0 && compressed.byteLength === compressed.buffer.byteLength
        ? (compressed as Uint8Array<ArrayBuffer>)
        : new Uint8Array(compressed);
    const source = new ReadableStream<BufferSource>({
      start(controller) {
        controller.enqueue(input);
        controller.close();
      },
    });
    const decompressedStream = source.pipeThrough(
      new DecompressionStream("gzip") as unknown as TransformStream<BufferSource, Uint8Array>,
    );
    return await readBoundedStream(
      decompressedStream,
      maxDecodedBytes,
      "DECODED_TOO_LARGE",
    );
  } catch (err) {
    if (err instanceof FallbackV2Error) throw err;
    throw new FallbackV2Error(
      "CORRUPTED_STREAM",
      "Failed to decompress fallback object safely",
      503,
    );
  }
}

export async function decodeJsonBounded<T = unknown>(
  compressed: Uint8Array,
  maxCompressedBytes = MAX_COMPRESSED_BYTES,
  maxDecodedBytes = MAX_DECODED_BYTES,
): Promise<{ value: T; decodedBytes: number }> {
  const raw = await gunzipBounded(compressed, maxCompressedBytes, maxDecodedBytes);
  try {
    const text = dec.decode(raw);
    return { value: JSON.parse(text) as T, decodedBytes: raw.byteLength };
  } catch {
    throw new FallbackV2Error(
      "INVALID_JSON",
      "Fallback shard contains invalid UTF-8 or malformed JSON",
      503,
    );
  }
}

function pickAllowed(
  record: Record<string, unknown>,
  fields: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    if (field in record && record[field] !== undefined) {
      out[field] = record[field];
    }
  }
  return out;
}

export function sanitizeJobForFallback(
  raw: Record<string, unknown>,
  includeDetail = false,
): Record<string, unknown> {
  const picked = pickAllowed(
    raw,
    includeDetail ? PUBLIC_JOB_DETAIL_FIELDS : PUBLIC_JOB_LISTING_FIELDS,
  );
  if ("source_url" in raw && typeof raw.source_url === "string") {
    picked.has_verified_source = /^https:\/\//i.test(raw.source_url);
  } else {
    picked.has_verified_source = raw.has_verified_source === true;
  }
  if (!Array.isArray(picked.skills)) {
    picked.skills = [];
  }
  return publicCatalogueView(picked, { alreadyPublic: true });
}

export function sanitizeCompanyForFallback(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const picked = pickAllowed(raw, PUBLIC_COMPANY_FIELDS);
  if (Array.isArray(raw.careerUrls)) {
    picked.hasCareerPortal =
      raw.careerUrls.length > 0 || raw.hasCareerPortal === true;
  } else {
    picked.hasCareerPortal = raw.hasCareerPortal === true;
  }
  return publicCatalogueView(picked, { alreadyPublic: true });
}

const VALID_GENERATION_RE = /^[a-z0-9][a-z0-9._-]{2,80}$/i;
const VALID_SHA256_RE = /^[a-f0-9]{64}$/;

function validateShardRef(
  ref: FallbackShardRef,
  expectedPrefix: string,
): void {
  if (
    !ref ||
    typeof ref.key !== "string" ||
    !ref.key.startsWith(expectedPrefix)
  ) {
    throw new FallbackV2Error(
      "CROSS_GENERATION_REFERENCE",
      "Shard reference does not belong to manifest generation",
      503,
    );
  }
  if (
    !Number.isSafeInteger(ref.count) ||
    ref.count < 0 ||
    !Number.isSafeInteger(ref.compressedBytes) ||
    ref.compressedBytes <= 0 ||
    ref.compressedBytes > MAX_COMPRESSED_BYTES ||
    !Number.isSafeInteger(ref.decodedBytes) ||
    ref.decodedBytes <= 0 ||
    ref.decodedBytes > MAX_DECODED_BYTES ||
    typeof ref.sha256 !== "string" ||
    !VALID_SHA256_RE.test(ref.sha256)
  ) {
    throw new FallbackV2Error(
      "INVALID_MANIFEST",
      "Shard reference metadata is invalid or exceeds limits",
      503,
    );
  }
}

function manifestIntegrityPayload(manifest: Omit<FallbackV2Manifest, "manifestIntegrity">): string {
  return JSON.stringify(manifest);
}

export async function validateFallbackV2Manifest(
  manifest: unknown,
  nowMs = Date.now(),
  options?: { skipIntegrityRehash?: boolean },
): Promise<FallbackV2Manifest> {
  if (!manifest || typeof manifest !== "object") {
    throw new FallbackV2Error("INVALID_MANIFEST", "Manifest must be an object", 503);
  }
  const m = manifest as FallbackV2Manifest;
  if (m.version !== FALLBACK_V2_VERSION) {
    throw new FallbackV2Error(
      "UNSUPPORTED_VERSION",
      `Unsupported fallback manifest version: ${String(m.version)}`,
      503,
    );
  }
  if (typeof m.generation !== "string" || !VALID_GENERATION_RE.test(m.generation)) {
    throw new FallbackV2Error("INVALID_MANIFEST", "Invalid generation identifier", 503);
  }
  const createdMs = Date.parse(m.createdAt ?? "");
  const expiresMs = Date.parse(m.expiresAt ?? "");
  if (!Number.isFinite(createdMs) || !Number.isFinite(expiresMs)) {
    throw new FallbackV2Error("INVALID_MANIFEST", "Invalid manifest timestamps", 503);
  }
  if (expiresMs <= createdMs || expiresMs - createdMs > FRESHNESS_WINDOW_MS) {
    throw new FallbackV2Error(
      "INVALID_MANIFEST",
      "Manifest freshness window exceeds 72 hours",
      503,
    );
  }
  if (expiresMs <= nowMs) {
    throw new FallbackV2Error("MANIFEST_EXPIRED", "Fallback manifest has expired", 503);
  }
  if (createdMs > nowMs + 5 * 60_000) {
    throw new FallbackV2Error(
      "INVALID_MANIFEST",
      "Manifest creation timestamp is unexpectedly in the future",
      503,
    );
  }
  if (
    !Number.isSafeInteger(m.jobCount) ||
    m.jobCount < 0 ||
    m.jobCount > MAX_FALLBACK_JOBS ||
    !Number.isSafeInteger(m.companyCount) ||
    m.companyCount < 0 ||
    m.companyCount > MAX_FALLBACK_COMPANIES
  ) {
    throw new FallbackV2Error("INVALID_MANIFEST", "Manifest counts exceed limits", 503);
  }
  if (typeof m.manifestIntegrity !== "string" || !VALID_SHA256_RE.test(m.manifestIntegrity)) {
    throw new FallbackV2Error("INVALID_MANIFEST", "Missing manifest integrity hash", 503);
  }

  const expectedPrefix = `${GENERATION_PREFIX}${m.generation}/`;
  const allGroups: FallbackShardRef[][] = [
    m.detailShards ?? [],
    m.jobIdBuckets ?? [],
    m.jobSlugBuckets ?? [],
    m.companyLookupBuckets ?? [],
    ...SUPPORTED_JOB_SORTS.map((s) => m.sorts?.[s] ?? []),
    ...SUPPORTED_COMPANY_SORTS.map((s) => m.companySorts?.[s] ?? []),
  ];
  for (const group of allGroups) {
    if (!Array.isArray(group)) {
      throw new FallbackV2Error("INVALID_MANIFEST", "Missing shard array", 503);
    }
    for (const ref of group) validateShardRef(ref, expectedPrefix);
  }
  const seenKeys = new Set<string>();
  for (const ref of m.detailShards) {
    if (seenKeys.has(ref.key)) {
      throw new FallbackV2Error("INVALID_MANIFEST", "Duplicate detail shard key", 503);
    }
    seenKeys.add(ref.key);
  }

  if (!options?.skipIntegrityRehash) {
    const { manifestIntegrity, ...rest } = m;
    const computed = await sha256Hex(enc.encode(manifestIntegrityPayload(rest)));
    if (computed !== manifestIntegrity) {
      throw new FallbackV2Error(
        "CHECKSUM_MISMATCH",
        "Manifest integrity checksum mismatch",
        503,
      );
    }
  }
  return m;
}

export class ShardLruCache {
  private entries = new Map<string, { value: unknown; bytes: number }>();
  private totalBytes = 0;
  hits = 0;
  misses = 0;

  constructor(
    private maxEntries = DEFAULT_SHARD_CACHE_MAX_ENTRIES,
    private maxBytes = DEFAULT_SHARD_CACHE_MAX_BYTES,
  ) {}

  get<T = unknown>(key: string): T | undefined {
    const existing = this.entries.get(key);
    if (!existing) {
      this.misses++;
      return undefined;
    }
    this.hits++;
    this.entries.delete(key);
    this.entries.set(key, existing);
    return existing.value as T;
  }

  set(key: string, value: unknown, bytes: number): void {
    if (bytes <= 0 || bytes > this.maxBytes || this.maxEntries <= 0) return;
    if (this.entries.has(key)) {
      this.totalBytes -= this.entries.get(key)!.bytes;
      this.entries.delete(key);
    }
    while (
      this.entries.size > 0 &&
      (this.entries.size >= this.maxEntries ||
        this.totalBytes + bytes > this.maxBytes)
    ) {
      const oldestKey = this.entries.keys().next().value!;
      this.totalBytes -= this.entries.get(oldestKey)!.bytes;
      this.entries.delete(oldestKey);
    }
    this.entries.set(key, { value, bytes });
    this.totalBytes += bytes;
  }

  stats() {
    return {
      entries: this.entries.size,
      bytes: this.totalBytes,
      hits: this.hits,
      misses: this.misses,
    };
  }
}

const cursorKeyCache = new Map<string, CryptoKey>();
const queryHashCache = new Map<string, string>();
const MAX_CURSOR_KEY_CACHE = 8;
const MAX_QUERY_HASH_CACHE = 32;

async function importCursorKey(secret: string | undefined): Promise<CryptoKey> {
  if (!secret || secret.length < MIN_CURSOR_SECRET_LENGTH) {
    throw new FallbackV2Error(
      "CURSOR_SECRET_UNAVAILABLE",
      "CATALOGUE_FALLBACK_CURSOR_SECRET must be configured with at least 32 characters",
      503,
    );
  }
  const cached = cursorKeyCache.get(secret);
  if (cached) return cached;
  const imported = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  if (cursorKeyCache.size >= MAX_CURSOR_KEY_CACHE) {
    const oldest = cursorKeyCache.keys().next().value;
    if (oldest !== undefined) cursorKeyCache.delete(oldest);
  }
  cursorKeyCache.set(secret, imported);
  return imported;
}

async function fallbackQueryHash(
  action: string,
  sort: string,
  limit: number,
): Promise<string> {
  const canonical = `action=${action}&limit=${limit}&sort=${sort}`;
  const cached = queryHashCache.get(canonical);
  if (cached) return cached;
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(canonical));
  const out = toBase64Url(new Uint8Array(digest));
  if (queryHashCache.size >= MAX_QUERY_HASH_CACHE) {
    const oldest = queryHashCache.keys().next().value;
    if (oldest !== undefined) queryHashCache.delete(oldest);
  }
  queryHashCache.set(canonical, out);
  return out;
}

export async function signFallbackCursor(
  params: {
    generation: string;
    action: "jobs" | "companies";
    sort: string;
    limit: number;
    page: number;
    afterId: string;
    expiresAt: string;
  },
  secret: string | undefined,
): Promise<string> {
  const key = await importCursorKey(secret);
  const q = await fallbackQueryHash(params.action, params.sort, params.limit);
  const payload = toBase64Url(
    enc.encode(
      JSON.stringify({
        g: params.generation,
        q,
        p: params.page,
        a: params.afterId,
        f: params.expiresAt,
      }),
    ),
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, enc.encode(payload)),
  );
  return `${payload}.${toBase64Url(sig)}`;
}

export async function verifyFallbackCursor(
  cursor: string,
  expected: {
    generation: string;
    action: "jobs" | "companies";
    sort: string;
    limit: number;
    expiresAt: string;
    nowMs: number;
  },
  secret: string | undefined,
): Promise<{ page: number; afterId: string }> {
  const key = await importCursorKey(secret);
  const parts = cursor.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new FallbackV2Error("INVALID_CURSOR", "Malformed fallback cursor", 400);
  }
  let sigBytes: Uint8Array;
  let parsed: any;
  try {
    sigBytes = fromBase64Url(parts[1]);
    const sigCopy = new Uint8Array(sigBytes);
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      sigCopy,
      enc.encode(parts[0]),
    );
    if (!ok) {
      throw new Error("BAD_SIG");
    }
    parsed = JSON.parse(dec.decode(fromBase64Url(parts[0])));
  } catch {
    throw new FallbackV2Error("INVALID_CURSOR", "Invalid fallback cursor signature", 400);
  }
  if (parsed.g !== expected.generation) {
    throw new FallbackV2Error("CURSOR_EXPIRED", "Cursor belongs to a stale generation", 400);
  }
  if (typeof parsed.f !== "string" || Date.parse(parsed.f) <= expected.nowMs) {
    throw new FallbackV2Error("CURSOR_EXPIRED", "Fallback cursor has expired", 400);
  }
  if (parsed.f !== expected.expiresAt) {
    throw new FallbackV2Error("CURSOR_EXPIRED", "Cursor freshness state mismatch", 400);
  }
  const expectedQ = await fallbackQueryHash(
    expected.action,
    expected.sort,
    expected.limit,
  );
  if (
    parsed.q !== expectedQ ||
    !Number.isSafeInteger(parsed.p) ||
    parsed.p < 2 ||
    parsed.p > MAX_CURSOR_PAGES ||
    typeof parsed.a !== "string" ||
    parsed.a.length === 0
  ) {
    throw new FallbackV2Error("INVALID_CURSOR", "Cursor does not match query", 400);
  }
  return { page: parsed.p, afterId: parsed.a };
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

function filterFreshJobs(jobs: any[], nowMs: number): any[] {
  const cutoffMs = nowMs - FRESHNESS_WINDOW_MS;
  return jobs.filter((j) => {
    if (!j || j.status !== "OPEN" || j.source_enabled === 0) return false;
    const checked = Date.parse(String(j.last_checked_at ?? ""));
    return Number.isFinite(checked) && checked >= cutoffMs && checked <= nowMs + 5 * 60_000;
  });
}

function compareJobsBySort(sort: SupportedJobSort) {
  return (a: any, b: any) => {
    if (sort === "company") {
      return (
        String(a.company_name ?? "").localeCompare(String(b.company_name ?? "")) ||
        String(a.title ?? "").localeCompare(String(b.title ?? "")) ||
        String(a.id).localeCompare(String(b.id))
      );
    }
    if (sort === "posted") {
      return (
        String(b.published_at ?? "").localeCompare(String(a.published_at ?? "")) ||
        String(a.id).localeCompare(String(b.id))
      );
    }
    return (
      String(b.last_checked_at ?? "").localeCompare(String(a.last_checked_at ?? "")) ||
      String(a.id).localeCompare(String(b.id))
    );
  };
}

function compareCompaniesBySort(sort: SupportedCompanySort) {
  return (a: any, b: any) => {
    if (sort === "name") {
      return (
        String(a.name ?? "").localeCompare(String(b.name ?? "")) ||
        String(a.id).localeCompare(String(b.id))
      );
    }
    return (
      String(b.addedAt ?? "").localeCompare(String(a.addedAt ?? "")) ||
      String(a.name ?? "").localeCompare(String(b.name ?? "")) ||
      String(a.id).localeCompare(String(b.id))
    );
  };
}

export type PublishResult = {
  generation: string;
  manifestKey: string;
  manifestSha256: string;
  objectCount: number;
  totalCompressedBytes: number;
  totalDecodedBytes: number;
  jobCount: number;
  companyCount: number;
  expiresAt: string;
};

export async function publishShardedFallbackV2(params: {
  bucket: R2FallbackBucket;
  generation: string;
  jobs: Array<Record<string, unknown>>;
  companies: Array<Record<string, unknown>>;
  now?: () => number;
  verifyReadBack?: boolean;
}): Promise<PublishResult> {
  if (!VALID_GENERATION_RE.test(params.generation)) {
    throw new FallbackV2Error("INVALID_GENERATION", "Invalid generation identifier", 400);
  }
  const existingManifest = await params.bucket.head(
    `${GENERATION_PREFIX}${params.generation}/manifest.json`,
  );
  if (existingManifest) {
    throw new FallbackV2Error(
      "DUPLICATE_GENERATION",
      `Fallback generation already exists: ${params.generation}`,
      409,
    );
  }
  const nowMs = (params.now ?? (() => Date.now()))();
  const cutoffMs = nowMs - FRESHNESS_WINDOW_MS;

  const freshJobsRaw = params.jobs.filter((j) => {
    if (j.status !== "OPEN" || j.source_enabled === 0) return false;
    const checked = Date.parse(String(j.last_checked_at ?? ""));
    return Number.isFinite(checked) && checked >= cutoffMs && checked <= nowMs + 5 * 60_000;
  });

  if (freshJobsRaw.length > MAX_FALLBACK_JOBS) {
    throw new FallbackV2Error(
      "FALLBACK_CAP_EXCEEDED",
      `Eligible jobs (${freshJobsRaw.length}) exceed ${MAX_FALLBACK_JOBS}`,
      400,
    );
  }

  const seenJobIds = new Set<string>();
  const listingJobs: any[] = [];
  const detailJobs: any[] = [];
  for (const raw of freshJobsRaw) {
    const id = String(raw.id ?? "").trim();
    if (!id || seenJobIds.has(id)) {
      throw new FallbackV2Error("DUPLICATE_ID", `Duplicate or missing job ID: ${id}`, 400);
    }
    seenJobIds.add(id);
    listingJobs.push(sanitizeJobForFallback(raw, false));
    detailJobs.push(sanitizeJobForFallback(raw, true));
  }

  const activeCompanyIds = new Set(listingJobs.map((j) => String(j.company_id ?? "")));
  const seenCompanyIds = new Set<string>();
  const sanitizedCompanies: any[] = [];
  for (const raw of params.companies) {
    const id = String(raw.id ?? "").trim();
    if (!id || !activeCompanyIds.has(id)) continue;
    if (seenCompanyIds.has(id)) {
      throw new FallbackV2Error("DUPLICATE_ID", `Duplicate company ID: ${id}`, 400);
    }
    seenCompanyIds.add(id);
    const c = sanitizeCompanyForFallback(raw);
    c.openJobsCount = listingJobs.filter((j) => j.company_id === id).length;
    sanitizedCompanies.push(c);
  }
  if (sanitizedCompanies.length > MAX_FALLBACK_COMPANIES) {
    throw new FallbackV2Error(
      "FALLBACK_CAP_EXCEEDED",
      `Eligible companies (${sanitizedCompanies.length}) exceed ${MAX_FALLBACK_COMPANIES}`,
      400,
    );
  }

  const prefix = `${GENERATION_PREFIX}${params.generation}/`;
  let totalCompressedBytes = 0;
  let totalDecodedBytes = 0;
  let objectCount = 0;
  const doReadBack = params.verifyReadBack !== false;

  const writeVerifiedShard = async (
    key: string,
    payload: unknown,
    count: number,
  ): Promise<FallbackShardRef> => {
    const decoded = enc.encode(JSON.stringify(payload));
    if (decoded.byteLength > MAX_DECODED_BYTES) {
      throw new FallbackV2Error("DECODED_TOO_LARGE", `Shard ${key} exceeds decoded limit`, 400);
    }
    const compressed = await gzipBytes(decoded);
    const sha256 = await sha256Hex(compressed);
    const putResult = await params.bucket.put(key, compressed, {
      contentType: "application/gzip",
      onlyIf: { etagDoesNotMatch: "*" },
    });
    if (!putResult) {
      throw new FallbackV2Error(
        "DUPLICATE_GENERATION",
        `Immutable shard already exists (concurrent same-generation publish): ${key}`,
        409,
      );
    }
    if (doReadBack) {
      const readObj = await params.bucket.get(key);
      if (!readObj) {
        throw new FallbackV2Error("READBACK_FAILED", `Read-back missing shard ${key}`, 503);
      }
      const readBytes = new Uint8Array(await readObj.arrayBuffer());
      const readSha = await sha256Hex(readBytes);
      if (readSha !== sha256) {
        throw new FallbackV2Error("CHECKSUM_MISMATCH", `Read-back checksum mismatch for ${key}`, 503);
      }
      await decodeJsonBounded(readBytes);
    }
    totalCompressedBytes += compressed.byteLength;
    totalDecodedBytes += decoded.byteLength;
    objectCount++;
    return {
      key,
      count,
      compressedBytes: compressed.byteLength,
      decodedBytes: decoded.byteLength,
      sha256,
    };
  };

  // Detail shards + lookup buckets
  const detailShards: FallbackShardRef[] = [];
  const jobIdMap: Array<Record<string, { shard: number; index: number }>> = Array.from(
    { length: LOOKUP_BUCKET_COUNT },
    () => ({}),
  );
  const jobSlugMap: Array<Record<string, { shard: number; index: number }>> = Array.from(
    { length: LOOKUP_BUCKET_COUNT },
    () => ({}),
  );

  const detailChunks = chunkArray(detailJobs, DETAIL_SHARD_SIZE);
  for (let s = 0; s < detailChunks.length; s++) {
    const chunk = detailChunks[s]!;
    detailShards.push(
      await writeVerifiedShard(`${prefix}details/${s}.json.gz`, chunk, chunk.length),
    );
    for (let i = 0; i < chunk.length; i++) {
      const j = chunk[i]!;
      const id = String(j.id);
      jobIdMap[deterministicBucket(id, LOOKUP_BUCKET_COUNT)]![id] = {
        shard: s,
        index: i,
      };
      if (j.company_slug && j.role_slug) {
        const slugKey = `${j.company_slug}/${j.role_slug}`;
        jobSlugMap[deterministicBucket(slugKey, LOOKUP_BUCKET_COUNT)]![slugKey] = {
          shard: s,
          index: i,
        };
      }
    }
  }

  const jobIdBuckets: FallbackShardRef[] = [];
  const jobSlugBuckets: FallbackShardRef[] = [];
  for (let b = 0; b < LOOKUP_BUCKET_COUNT; b++) {
    jobIdBuckets.push(
      await writeVerifiedShard(
        `${prefix}idx/job-id/${b}.json.gz`,
        jobIdMap[b],
        Object.keys(jobIdMap[b]!).length,
      ),
    );
    jobSlugBuckets.push(
      await writeVerifiedShard(
        `${prefix}idx/job-slug/${b}.json.gz`,
        jobSlugMap[b],
        Object.keys(jobSlugMap[b]!).length,
      ),
    );
  }

  // Listing shards per supported sort
  const sorts = {} as Record<SupportedJobSort, FallbackShardRef[]>;
  for (const sort of SUPPORTED_JOB_SORTS) {
    const sorted = [...listingJobs].sort(compareJobsBySort(sort));
    const chunks = chunkArray(sorted, LISTING_SHARD_SIZE);
    sorts[sort] = [];
    for (let s = 0; s < chunks.length; s++) {
      sorts[sort].push(
        await writeVerifiedShard(
          `${prefix}listings/${sort}/${s}.json.gz`,
          chunks[s],
          chunks[s]!.length,
        ),
      );
    }
  }

  // Company shards + lookup buckets
  const companyLookupMap: Array<Record<string, { shard: number; index: number }>> =
    Array.from({ length: LOOKUP_BUCKET_COUNT }, () => ({}));
  const companySorts = {} as Record<SupportedCompanySort, FallbackShardRef[]>;
  for (const sort of SUPPORTED_COMPANY_SORTS) {
    const sorted = [...sanitizedCompanies].sort(compareCompaniesBySort(sort));
    const chunks = chunkArray(sorted, COMPANY_SHARD_SIZE);
    companySorts[sort] = [];
    for (let s = 0; s < chunks.length; s++) {
      const chunk = chunks[s]!;
      companySorts[sort].push(
        await writeVerifiedShard(
          `${prefix}companies/${sort}/${s}.json.gz`,
          chunk,
          chunk.length,
        ),
      );
      if (sort === "name") {
        for (let i = 0; i < chunk.length; i++) {
          const c = chunk[i]!;
          const id = String(c.id);
          companyLookupMap[deterministicBucket(id, LOOKUP_BUCKET_COUNT)]![id] = {
            shard: s,
            index: i,
          };
          if (c.profilePath) {
            const pathKey = `path:${c.profilePath}`;
            companyLookupMap[deterministicBucket(pathKey, LOOKUP_BUCKET_COUNT)]![
              pathKey
            ] = { shard: s, index: i };
          }
        }
      }
    }
  }

  const companyLookupBuckets: FallbackShardRef[] = [];
  for (let b = 0; b < LOOKUP_BUCKET_COUNT; b++) {
    companyLookupBuckets.push(
      await writeVerifiedShard(
        `${prefix}idx/company/${b}.json.gz`,
        companyLookupMap[b],
        Object.keys(companyLookupMap[b]!).length,
      ),
    );
  }

  // Facets precomputed into manifest (0 extra shard reads for counts/facets)
  const companyGroups = new Map<
    string,
    { id: string; name: string; count: number; location: string | null; logoUrl: string | null }
  >();
  for (const j of listingJobs) {
    const cid = String(j.company_id ?? "");
    const existing = companyGroups.get(cid) ?? {
      id: cid,
      name: String(j.company_name ?? ""),
      count: 0,
      location: (j.location as string | null) ?? null,
      logoUrl: (j.company_logo_url as string | null) ?? null,
    };
    existing.count++;
    companyGroups.set(cid, existing);
  }
  const groupRows = [...companyGroups.values()];
  const createdAt = new Date(nowMs).toISOString();
  const minChecked = listingJobs.reduce(
    (min, j) => Math.min(min, Date.parse(String(j.last_checked_at))),
    nowMs,
  );
  const expiresAt = new Date(
    Math.min(nowMs + FRESHNESS_WINDOW_MS, minChecked + FRESHNESS_WINDOW_MS),
  ).toISOString();

  const manifestBody: Omit<FallbackV2Manifest, "manifestIntegrity"> = {
    version: FALLBACK_V2_VERSION,
    generation: params.generation,
    createdAt,
    expiresAt,
    jobCount: listingJobs.length,
    companyCount: sanitizedCompanies.length,
    mode: "emergency-limited",
    listingShardSize: LISTING_SHARD_SIZE,
    detailShardSize: DETAIL_SHARD_SIZE,
    companyShardSize: COMPANY_SHARD_SIZE,
    lookupBucketCount: LOOKUP_BUCKET_COUNT,
    sorts,
    companySorts,
    detailShards,
    jobIdBuckets,
    jobSlugBuckets,
    companyLookupBuckets,
    facets: {
      total: listingJobs.length,
      companies: groupRows
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => [c.name, c.count]),
      featured: [...groupRows].sort((a, b) => b.count - a.count).slice(0, 3),
      locations: [
        ...new Set(listingJobs.map((j) => j.location).filter(Boolean) as string[]),
      ],
      remoteTotal: listingJobs.filter((j) => j.work_mode === "Remote").length,
    },
    companyFacets: {
      total: sanitizedCompanies.length,
      added: sanitizedCompanies.filter((c) => Boolean(c.addedAt)).length,
      industries: [
        ...new Set(
          sanitizedCompanies.map((c) => c.industry).filter(Boolean) as string[],
        ),
      ].sort(),
      locations: [
        ...new Set(
          sanitizedCompanies
            .flatMap((c) => [c.city, c.country])
            .filter(Boolean) as string[],
        ),
      ].sort(),
    },
    totalCompressedBytes,
    totalDecodedBytes,
  };

  const manifestIntegrity = await sha256Hex(
    enc.encode(manifestIntegrityPayload(manifestBody)),
  );
  const fullManifest: FallbackV2Manifest = { ...manifestBody, manifestIntegrity };
  const manifestBytes = enc.encode(JSON.stringify(fullManifest));
  if (manifestBytes.byteLength > MAX_MANIFEST_BYTES) {
    throw new FallbackV2Error("MANIFEST_TOO_LARGE", "Manifest exceeds size limit", 400);
  }
  const manifestSha256 = await sha256Hex(manifestBytes);
  const manifestKey = `${prefix}manifest.json`;

  // Write immutable manifest ONLY after every shard passed read-back verification.
  const manifestPut = await params.bucket.put(manifestKey, manifestBytes, {
    contentType: "application/json",
    onlyIf: { etagDoesNotMatch: "*" },
  });
  if (!manifestPut) {
    throw new FallbackV2Error(
      "DUPLICATE_GENERATION",
      `Immutable manifest already exists for generation: ${params.generation}`,
      409,
    );
  }
  objectCount++;

  // Conditional active pointer promotion (prevents overwriting a concurrent publish).
  // Note: R2 does not provide multi-object transactions; previous valid generation remains intact.
  const existingPointer = await params.bucket.head(ACTIVE_POINTER_KEY);
  const pointer: FallbackV2ActivePointer = {
    version: FALLBACK_V2_VERSION,
    generation: params.generation,
    manifestKey,
    manifestSha256,
    promotedAt: new Date(nowMs).toISOString(),
    expiresAt,
  };
  let promoteRes: { etag: string; size: number } | null;
  try {
    promoteRes = await params.bucket.put(
      ACTIVE_POINTER_KEY,
      enc.encode(JSON.stringify(pointer)),
      {
        contentType: "application/json",
        onlyIf: existingPointer
          ? { etagMatches: existingPointer.etag }
          : { etagDoesNotMatch: "*" },
      },
    );
  } catch (err) {
    // Transport error during conditional promotion leaves an unavoidable ambiguity window:
    // the storage layer may or may not have persisted active.json. Do NOT retry blindly.
    throw new FallbackV2Error(
      "AMBIGUOUS_PROMOTION",
      `Active generation pointer promotion outcome is unknown; inspect ${ACTIVE_POINTER_KEY} before retrying (${err instanceof Error ? err.message : String(err)})`,
      503,
    );
  }
  if (!promoteRes) {
    throw new FallbackV2Error(
      "CONCURRENT_PUBLICATION",
      "Active generation pointer changed during publication; retry safely",
      409,
    );
  }

  return {
    generation: params.generation,
    manifestKey,
    manifestSha256,
    objectCount,
    totalCompressedBytes,
    totalDecodedBytes,
    jobCount: listingJobs.length,
    companyCount: sanitizedCompanies.length,
    expiresAt,
  };
}

export function createShardedFallbackV2Reader(options: {
  bucket: R2FallbackBucket;
  cursorSecret?: string | undefined;
  shardCache?: ShardLruCache;
  now?: () => number;
}) {
  const cache = options.shardCache ?? new ShardLruCache();
  const nowFn = options.now ?? (() => Date.now());
  let objectReads = 0;

  async function readVerifiedJson<T>(ref: FallbackShardRef): Promise<T> {
    const cached = cache.get<T>(ref.key);
    if (cached !== undefined) return cached;

    objectReads++;
    const obj = await options.bucket.get(ref.key);
    if (!obj) {
      throw new FallbackV2Error(
        "MISSING_SHARD",
        `Fallback shard not found: ${ref.key}`,
        503,
      );
    }
    if (obj.size > MAX_COMPRESSED_BYTES) {
      throw new FallbackV2Error(
        "COMPRESSED_TOO_LARGE",
        `Shard exceeds compressed limit: ${ref.key}`,
        503,
      );
    }
    const compressed = await readBoundedStream(
      obj.body,
      MAX_COMPRESSED_BYTES,
      "COMPRESSED_TOO_LARGE",
    );
    const actualSha = await sha256Hex(compressed);
    if (actualSha !== ref.sha256) {
      throw new FallbackV2Error(
        "CHECKSUM_MISMATCH",
        `Shard checksum mismatch: ${ref.key}`,
        503,
      );
    }
    const { value, decodedBytes } = await decodeJsonBounded<T>(
      compressed,
      MAX_COMPRESSED_BYTES,
      MAX_DECODED_BYTES,
    );
    cache.set(ref.key, value, decodedBytes);
    return value;
  }

  async function loadActiveManifest(nowMs: number): Promise<FallbackV2Manifest> {
    objectReads++;
    const ptrObj = await options.bucket.get(ACTIVE_POINTER_KEY);
    if (!ptrObj) {
      throw new FallbackV2Error("MISSING_MANIFEST", "Fallback active pointer missing", 503);
    }
    const ptrBytes = await readBoundedStream(ptrObj.body, MAX_MANIFEST_BYTES, "INVALID_MANIFEST");
    let pointer: FallbackV2ActivePointer;
    try {
      pointer = JSON.parse(dec.decode(ptrBytes));
    } catch {
      throw new FallbackV2Error("INVALID_MANIFEST", "Active pointer JSON malformed", 503);
    }
    if (
      pointer.version !== FALLBACK_V2_VERSION ||
      typeof pointer.manifestKey !== "string" ||
      !pointer.manifestKey.startsWith(`${GENERATION_PREFIX}${pointer.generation}/`)
    ) {
      throw new FallbackV2Error("INVALID_MANIFEST", "Active pointer invalid", 503);
    }

    const cachedManifest = cache.get<FallbackV2Manifest>(pointer.manifestKey);
    if (cachedManifest) {
      if (Date.parse(cachedManifest.expiresAt) <= nowMs) {
        throw new FallbackV2Error("MANIFEST_EXPIRED", "Fallback manifest has expired", 503);
      }
      return cachedManifest;
    }

    objectReads++;
    const manObj = await options.bucket.get(pointer.manifestKey);
    if (!manObj) {
      throw new FallbackV2Error("MISSING_MANIFEST", "Fallback manifest object missing", 503);
    }
    const manBytes = await readBoundedStream(manObj.body, MAX_MANIFEST_BYTES, "MANIFEST_TOO_LARGE");
    let pointerHashVerified = false;
    if (pointer.manifestSha256 !== undefined) {
      if (
        typeof pointer.manifestSha256 !== "string" ||
        !VALID_SHA256_RE.test(pointer.manifestSha256)
      ) {
        throw new FallbackV2Error(
          "INVALID_MANIFEST",
          "Active pointer manifestSha256 is malformed",
          503,
        );
      }
      if ((await sha256Hex(manBytes)) !== pointer.manifestSha256) {
        throw new FallbackV2Error(
          "CHECKSUM_MISMATCH",
          "Manifest SHA-256 does not match active pointer",
          503,
        );
      }
      pointerHashVerified = true;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(dec.decode(manBytes));
    } catch {
      throw new FallbackV2Error("INVALID_MANIFEST", "Manifest JSON malformed", 503);
    }
    const validated = await validateFallbackV2Manifest(
      raw,
      nowMs,
      pointerHashVerified ? { skipIntegrityRehash: true } : undefined,
    );
    if (validated.generation !== pointer.generation) {
      throw new FallbackV2Error(
        "CROSS_GENERATION_REFERENCE",
        "Manifest generation does not match active pointer",
        503,
      );
    }
    cache.set(pointer.manifestKey, validated, manBytes.byteLength);
    return validated;
  }

  return {
    getStats() {
      return { objectReads, cache: cache.stats() };
    },
    resetObjectReads() {
      objectReads = 0;
    },
    async read(url: URL): Promise<Record<string, unknown>> {
      const nowMs = nowFn();
      const p = url.searchParams;
      const action = p.get("action") ?? "jobs";
      const manifest = await loadActiveManifest(nowMs);
      const baseMeta = {
        fallback: true,
        fallbackVersion: FALLBACK_V2_VERSION,
        fallbackMode: "emergency-limited",
        generation: manifest.generation,
        snapshotAt: manifest.createdAt,
        validUntil: manifest.expiresAt,
      };

      if (action === "counts") {
        return { companies: manifest.companyCount, total: manifest.jobCount, ...baseMeta };
      }
      if (action === "facets") {
        return { ...manifest.facets, ...baseMeta };
      }
      if (action === "company_facets") {
        return { ...manifest.companyFacets, ...baseMeta };
      }

      if (action === "job") {
        const id = p.get("id");
        const companySlug = p.get("company");
        const roleSlug = p.get("role");
        let loc: { shard: number; index: number } | undefined;
        if (id) {
          const ref = manifest.jobIdBuckets[deterministicBucket(id, manifest.lookupBucketCount)];
          if (ref) {
            const bucket = await readVerifiedJson<Record<string, { shard: number; index: number }>>(ref);
            loc = bucket[id];
          }
        } else if (companySlug && roleSlug) {
          const slugKey = `${companySlug}/${roleSlug}`;
          const ref = manifest.jobSlugBuckets[deterministicBucket(slugKey, manifest.lookupBucketCount)];
          if (ref) {
            const bucket = await readVerifiedJson<Record<string, { shard: number; index: number }>>(ref);
            loc = bucket[slugKey];
          }
        } else {
          throw new FallbackV2Error("INVALID_QUERY", "Job lookup requires id or company+role", 400);
        }
        if (!loc) return { job: null, ...baseMeta };
        const shardRef = manifest.detailShards[loc.shard];
        if (!shardRef) throw new FallbackV2Error("MISSING_SHARD", "Detail shard missing", 503);
        const shard = await readVerifiedJson<any[]>(shardRef);
        const candidate = shard[loc.index];
        const fresh = candidate ? filterFreshJobs([candidate], nowMs)[0] : undefined;
        return {
          job: fresh ? sanitizeJobForFallback(fresh, true) : null,
          ...baseMeta,
        };
      }

      if (action === "company") {
        const id = p.get("id");
        const path = p.get("path");
        const lookupKey = id ? id : path ? `path:${path}` : "";
        if (!lookupKey) {
          throw new FallbackV2Error("INVALID_QUERY", "Company lookup requires id or path", 400);
        }
        const ref = manifest.companyLookupBuckets[deterministicBucket(lookupKey, manifest.lookupBucketCount)];
        if (!ref) return { company: null, ...baseMeta };
        const bucket = await readVerifiedJson<Record<string, { shard: number; index: number }>>(ref);
        const loc = bucket[lookupKey];
        if (!loc) return { company: null, ...baseMeta };
        const shardRef = manifest.companySorts.name[loc.shard];
        if (!shardRef) throw new FallbackV2Error("MISSING_SHARD", "Company shard missing", 503);
        const shard = await readVerifiedJson<any[]>(shardRef);
        const company = shard[loc.index];
        return {
          company: company ? sanitizeCompanyForFallback(company) : null,
          ...baseMeta,
        };
      }

      if (action === "companies") {
        for (const restricted of ["query", "city", "industry", "added"]) {
          if (p.get(restricted)?.trim()) {
            throw new FallbackV2Error(
              "EMERGENCY_FALLBACK_LIMITED",
              `Company filter "${restricted}" is disabled during emergency fallback mode.`,
              503,
              300,
            );
          }
        }
        const sort = (p.get("sort") ?? "added") as SupportedCompanySort;
        if (!SUPPORTED_COMPANY_SORTS.includes(sort)) {
          throw new FallbackV2Error("EMERGENCY_FALLBACK_LIMITED", "Unsupported sort in fallback", 503, 300);
        }
        const limit = Number(p.get("limit") ?? DEFAULT_PAGE_LIMIT);
        const offset = Number(p.get("offset") ?? 0);
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > DEFAULT_PAGE_LIMIT || offset !== 0) {
          throw new FallbackV2Error("INVALID_QUERY", "Invalid pagination parameters", 400);
        }
        const shardRefs = manifest.companySorts[sort];
        let page = 1;
        let afterId: string | undefined;
        if (p.has("cursor")) {
          const verified = await verifyFallbackCursor(
            p.get("cursor")!,
            { generation: manifest.generation, action: "companies", sort, limit, expiresAt: manifest.expiresAt, nowMs },
            options.cursorSecret,
          );
          page = verified.page;
          afterId = verified.afterId;
        }
        const rows: any[] = [];
        let foundAfter = afterId === undefined;
        let hasMore = false;
        for (const ref of shardRefs) {
          const shard = await readVerifiedJson<any[]>(ref);
          for (const item of shard) {
            if (!foundAfter) {
              if (String(item.id) === afterId) foundAfter = true;
              continue;
            }
            if (rows.length < limit) rows.push(sanitizeCompanyForFallback(item));
            else {
              hasMore = true;
              break;
            }
          }
          if (hasMore) break;
        }
        const nextCursor =
          hasMore && page < MAX_CURSOR_PAGES && rows.length > 0
            ? await signFallbackCursor(
                {
                  generation: manifest.generation,
                  action: "companies",
                  sort,
                  limit,
                  page: page + 1,
                  afterId: String(rows.at(-1)!.id),
                  expiresAt: manifest.expiresAt,
                },
                options.cursorSecret,
              )
            : null;
        return { rows, nextCursor, total: manifest.companyCount, ...baseMeta };
      }

      if (action === "jobs") {
        for (const filter of EMERGENCY_UNSUPPORTED_JOB_FILTERS) {
          if (p.get(filter)?.trim()) {
            throw new FallbackV2Error(
              "EMERGENCY_FALLBACK_LIMITED",
              `Filter "${filter}" is disabled during emergency fallback mode. Browse unfiltered jobs or retry shortly.`,
              503,
              300,
            );
          }
        }
        const sort = (p.get("sort") ?? "recent") as SupportedJobSort;
        if (!SUPPORTED_JOB_SORTS.includes(sort)) {
          throw new FallbackV2Error("EMERGENCY_FALLBACK_LIMITED", "Unsupported sort in fallback", 503, 300);
        }
        const limit = Number(p.get("limit") ?? DEFAULT_PAGE_LIMIT);
        const offset = Number(p.get("offset") ?? 0);
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > DEFAULT_PAGE_LIMIT || offset !== 0) {
          throw new FallbackV2Error("INVALID_QUERY", "Invalid pagination parameters", 400);
        }
        let page = 1;
        let afterId: string | undefined;
        if (p.has("cursor")) {
          const verified = await verifyFallbackCursor(
            p.get("cursor")!,
            { generation: manifest.generation, action: "jobs", sort, limit, expiresAt: manifest.expiresAt, nowMs },
            options.cursorSecret,
          );
          page = verified.page;
          afterId = verified.afterId;
        }
        const shardRefs = manifest.sorts[sort];
        const rows: any[] = [];
        let foundAfter = afterId === undefined;
        let hasMore = false;
        const cutoffMs = nowMs - FRESHNESS_WINDOW_MS;
        const maxFutureMs = nowMs + 5 * 60_000;
        for (const ref of shardRefs) {
          const shard = await readVerifiedJson<any[]>(ref);
          for (const item of shard) {
            if (!foundAfter) {
              if (String(item.id) === afterId) foundAfter = true;
              continue;
            }
            const checked = Date.parse(String(item?.last_checked_at ?? ""));
            if (!Number.isFinite(checked) || checked < cutoffMs || checked > maxFutureMs) {
              continue;
            }
            if (rows.length < limit) {
              rows.push({ ...sanitizeJobForFallback(item, false), description: null });
            } else {
              hasMore = true;
              break;
            }
          }
          if (hasMore) break;
        }
        const nextCursor =
          hasMore && page < MAX_CURSOR_PAGES && rows.length > 0
            ? await signFallbackCursor(
                {
                  generation: manifest.generation,
                  action: "jobs",
                  sort,
                  limit,
                  page: page + 1,
                  afterId: String(rows.at(-1)!.id),
                  expiresAt: manifest.expiresAt,
                },
                options.cursorSecret,
              )
            : null;
        return {
          rows,
          nextCursor,
          total: manifest.jobCount,
          remoteTotal: manifest.facets.remoteTotal,
          ...baseMeta,
        };
      }

      throw new FallbackV2Error("EMERGENCY_FALLBACK_LIMITED", "Action unavailable in fallback mode", 503, 300);
    },
  };
}

/**
 * Post-commit runner boundary helper: a confirmed database commit followed by a
 * failed fallback publication MUST be reported truthfully as committed_incomplete,
 * never as a pre-commit rollback or aborted write.
 */
export async function runPostCommitFallbackPublish(params: {
  publish: () => Promise<PublishResult>;
}): Promise<
  | { outcome: "committed_and_published"; result: PublishResult }
  | { outcome: "committed_incomplete"; code: string; error: string }
> {
  try {
    const result = await params.publish();
    return { outcome: "committed_and_published", result };
  } catch (err: any) {
    return {
      outcome: "committed_incomplete",
      code: err instanceof FallbackV2Error ? err.code : "FALLBACK_PUBLISH_FAILED",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Minimal structural type matching Cloudflare Workers R2Bucket binding. */
export type CloudflareR2BucketLike = {
  get: (key: string) => Promise<{
    key?: string;
    size: number;
    etag: string;
    arrayBuffer: () => Promise<ArrayBuffer>;
    body: ReadableStream<Uint8Array> | null;
  } | null>;
  head: (key: string) => Promise<{ size: number; etag: string } | null>;
  put?: (
    key: string,
    value: Uint8Array | string,
    options?: {
      httpMetadata?: { contentType?: string };
      onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string };
    },
  ) => Promise<{ etag: string; size: number } | null>;
};

/**
 * Explicit adapter converting a real Cloudflare Workers R2Bucket binding into
 * the portable R2FallbackBucket interface, including conditional ETag semantics.
 */
export function adaptCloudflareR2Bucket(cfBucket: CloudflareR2BucketLike): R2FallbackBucket {
  return {
    async get(key) {
      const obj = await cfBucket.get(key);
      if (!obj || !obj.body) return null;
      return {
        key: obj.key ?? key,
        size: obj.size,
        etag: obj.etag,
        arrayBuffer: () => obj.arrayBuffer(),
        body: obj.body,
      };
    },
    async head(key) {
      const obj = await cfBucket.head(key);
      return obj ? { size: obj.size, etag: obj.etag } : null;
    },
    async put(key, value, options) {
      if (!cfBucket.put) {
        throw new FallbackV2Error("READ_ONLY_BUCKET", "R2 binding is read-only", 503);
      }
      const cfOpts: {
        httpMetadata?: { contentType?: string };
        onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string };
      } = {};
      if (options?.contentType) {
        cfOpts.httpMetadata = { contentType: options.contentType };
      }
      if (options?.onlyIf) {
        cfOpts.onlyIf = options.onlyIf;
      }
      return cfBucket.put(key, value, cfOpts);
    },
  };
}

/** Isolated in-memory R2 mock with conditional writes, ETag tracking, and fault hooks. */
export function createInMemoryR2Bucket(options?: {
  onGet?: (key: string) => void | Promise<void>;
  onPut?: (key: string, bytes: Uint8Array) => void | Promise<void>;
}) {
  const store = new Map<string, { bytes: Uint8Array; etag: string }>();
  let seq = 0;
  let reads = 0;
  let writes = 0;

  const bucket: R2FallbackBucket = {
    async get(key) {
      reads++;
      if (options?.onGet) await options.onGet(key);
      const entry = store.get(key);
      if (!entry) return null;
      const copy = new Uint8Array(entry.bytes);
      return {
        key,
        size: copy.byteLength,
        etag: entry.etag,
        async arrayBuffer() {
          return copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength);
        },
        body: new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(copy);
            controller.close();
          },
        }),
      };
    },
    async head(key) {
      const entry = store.get(key);
      return entry ? { size: entry.bytes.byteLength, etag: entry.etag } : null;
    },
    async put(key, value, putOpts) {
      const bytes = typeof value === "string" ? enc.encode(value) : new Uint8Array(value);
      if (options?.onPut) await options.onPut(key, bytes);
      const current = store.get(key);
      if (putOpts?.onlyIf?.etagMatches !== undefined) {
        if (!current || current.etag !== putOpts.onlyIf.etagMatches) return null;
      }
      if (putOpts?.onlyIf?.etagDoesNotMatch === "*" && current) {
        return null;
      }
      writes++;
      const etag = `etag-${++seq}`;
      store.set(key, { bytes, etag });
      return { etag, size: bytes.byteLength };
    },
  };

  return {
    bucket,
    store,
    stats: () => ({ reads, writes, objectCount: store.size }),
    corruptObject(key: string, newBytes: Uint8Array) {
      const entry = store.get(key);
      if (entry) store.set(key, { bytes: newBytes, etag: entry.etag });
    },
  };
}
