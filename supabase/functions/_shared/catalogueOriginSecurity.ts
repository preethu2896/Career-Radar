/**
 * DBOPT-08 (Reconstructed Phase R3G, 2026-12-28)
 * Portable origin authentication, IPv4/IPv6 /64 normalization, bounded per-instance
 * rate limiter, usage circuit breaker, and disabled December public browsing policy.
 *
 * Zero Node-only imports; compatible with Node, Deno, and edge runtimes.
 */

import {
  HISTORICAL_PARTIAL_READS,
  HISTORICAL_PARTIAL_REQUEST_ID,
  MONTHLY_PLANNING_READ_CEILING,
  type UsageEvidenceSnapshot,
} from "./catalogueUsageConstants.ts";

export const ORIGIN_AUTH_HEADER = "x-careerradar-origin-key";
export const ORIGIN_RATE_LIMIT_PER_MIN = 120;
export const ORIGIN_RATE_LIMIT_WINDOW_MS = 60_000;
export const ORIGIN_RATE_LIMIT_MAX_BUCKETS = 2048;

export const USAGE_REFRESH_INTERVAL_MS = 60_000;
export const USAGE_REFRESH_TIMEOUT_MS = 2_500;
export const USAGE_MAX_STALE_WINDOW_MS = 180_000;
export const USAGE_FAILURE_BACKOFF_MS = 15_000;

const utf8 = new TextEncoder();

/** Constant-time UTF-8 string comparison (no early exit on mismatch). */
export function constantTimeEqual(a: string, b: string): boolean {
  const ab = utf8.encode(a);
  const bb = utf8.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Verifies server-to-server origin secret with current + next rotation support.
 * Fails closed when CATALOGUE_ORIGIN_SECRET is missing or empty.
 */
export function verifyOriginSecret(
  presented: string | null | undefined,
  env: { current?: string | undefined; next?: string | undefined },
): { ok: boolean; reason?: "NOT_CONFIGURED" | "MISSING_SECRET" | "INVALID_SECRET" } {
  const current = env.current?.trim() ?? "";
  const next = env.next?.trim() ?? "";
  if (!current) {
    return { ok: false, reason: "NOT_CONFIGURED" };
  }
  if (!presented || typeof presented !== "string") {
    return { ok: false, reason: "MISSING_SECRET" };
  }
  const matchCurrent = constantTimeEqual(presented, current);
  const matchNext = next.length > 0 ? constantTimeEqual(presented, next) : false;
  if (matchCurrent || matchNext) {
    return { ok: true };
  }
  return { ok: false, reason: "INVALID_SECRET" };
}

function expandIpv6(ip: string): string[] | null {
  const lower = ip.toLowerCase();
  const parts = lower.split("::");
  if (parts.length > 2) return null;
  const left = parts[0] ? parts[0].split(":").filter(Boolean) : [];
  const right = parts.length === 2 && parts[1] ? parts[1].split(":").filter(Boolean) : [];

  // Handle embedded IPv4 tail (e.g. ::ffff:192.0.2.1)
  const convertTail = (groups: string[]): string[] | null => {
    const last = groups.at(-1);
    if (!last || !last.includes(".")) return groups;
    const octets = last.split(".");
    if (octets.length !== 4) return null;
    const nums = octets.map((o) => (/^\d{1,3}$/.test(o) ? Number(o) : -1));
    if (nums.some((n) => n < 0 || n > 255)) return null;
    const h1 = (((nums[0]! << 8) | nums[1]!) >>> 0).toString(16);
    const h2 = (((nums[2]! << 8) | nums[3]!) >>> 0).toString(16);
    return [...groups.slice(0, -1), h1, h2];
  };

  const normRight = parts.length === 2 ? convertTail(right) : right;
  const normLeft = parts.length === 1 ? convertTail(left) : left;
  if (!normLeft || !normRight) return null;

  const missing = 8 - (normLeft.length + normRight.length);
  if (parts.length === 2 ? missing < 1 : missing !== 0) return null;
  const full = [
    ...normLeft,
    ...Array.from({ length: parts.length === 2 ? missing : 0 }, () => "0"),
    ...normRight,
  ];
  if (full.length !== 8) return null;
  if (full.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return full.map((g) => g.padStart(4, "0"));
}

/**
 * Normalizes trusted client IPs to IPv4 or canonical IPv6 /64 prefix buckets.
 * IPv4-mapped IPv6 addresses (::ffff:a.b.c.d) normalize to IPv4.
 */
export function normalizeClientIpBucket(rawIp: string | null | undefined): string {
  if (!rawIp || typeof rawIp !== "string") return "unknown";
  const trimmed = rawIp.trim();
  if (!trimmed) return "unknown";
  // Plain IPv4
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(trimmed)) {
    const octets = trimmed.split(".").map(Number);
    if (octets.every((n) => n >= 0 && n <= 255)) return trimmed;
    return "unknown";
  }
  const groups = expandIpv6(trimmed);
  if (!groups) return "unknown";
  // IPv4-mapped IPv6: 0000:0000:0000:0000:0000:ffff:xxxx:xxxx
  if (
    groups[0] === "0000" &&
    groups[1] === "0000" &&
    groups[2] === "0000" &&
    groups[3] === "0000" &&
    groups[4] === "0000" &&
    groups[5] === "ffff"
  ) {
    const hi = parseInt(groups[6]!, 16);
    const lo = parseInt(groups[7]!, 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }
  // Canonical IPv6 /64 prefix
  return `${groups.slice(0, 4).join(":")}::/64`;
}

export type RateLimitDecision = {
  allowed: boolean;
  bucket: string;
  remaining: number;
  retryAfterSeconds: number;
  reason?: "RATE_LIMITED" | "CAPACITY_EXHAUSTED";
};

/**
 * Per-instance bounded rate limiter (NOT globally distributed across edge isolates).
 * Expiry-first cleanup; NEVER clears active buckets when capacity is exhausted.
 */
export class BoundedOriginRateLimiter {
  private buckets = new Map<string, { count: number; windowStart: number }>();
  constructor(
    private readonly limit = ORIGIN_RATE_LIMIT_PER_MIN,
    private readonly windowMs = ORIGIN_RATE_LIMIT_WINDOW_MS,
    private readonly maxBuckets = ORIGIN_RATE_LIMIT_MAX_BUCKETS,
  ) {}

  get size(): number {
    return this.buckets.size;
  }

  private pruneExpired(now: number): void {
    for (const [key, entry] of this.buckets.entries()) {
      if (now - entry.windowStart >= this.windowMs) {
        this.buckets.delete(key);
      }
    }
  }

  check(rawIp: string | null | undefined, now = Date.now(), consume = true): RateLimitDecision {
    const bucket = normalizeClientIpBucket(rawIp);
    const existing = this.buckets.get(bucket);
    if (existing && now - existing.windowStart < this.windowMs) {
      if (existing.count >= this.limit) {
        return {
          allowed: false,
          bucket,
          remaining: 0,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((existing.windowStart + this.windowMs - now) / 1000),
          ),
          reason: "RATE_LIMITED",
        };
      }
      if (consume) existing.count += 1;
      return {
        allowed: true,
        bucket,
        remaining: Math.max(0, this.limit - existing.count),
        retryAfterSeconds: 0,
      };
    }

    if (this.buckets.size >= this.maxBuckets) {
      this.pruneExpired(now);
    }
    if (this.buckets.size >= this.maxBuckets && !this.buckets.has(bucket)) {
      return {
        allowed: false,
        bucket,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil(this.windowMs / 1000)),
        reason: "CAPACITY_EXHAUSTED",
      };
    }

    const nextCount = consume ? 1 : 0;
    this.buckets.set(bucket, { count: nextCount, windowStart: now });
    return {
      allowed: true,
      bucket,
      remaining: Math.max(0, this.limit - nextCount),
      retryAfterSeconds: 0,
    };
  }
}

export type CircuitState = {
  allowed: boolean;
  reason?: string;
  lastHealthyAt: number | null;
  rowsRead: number | null;
};

/**
 * Usage circuit breaker backed by get_catalogue_usage_evidence snapshots.
 * Coalesces concurrent refreshes; fails closed on stale/missing/malformed/ceiling breach.
 */
export class CatalogueUsageCircuitBreaker {
  private lastHealthyAt: number | null = null;
  private lastRowsRead: number | null = null;
  private nextRefreshAt = 0;
  private backoffUntil = 0;
  private inFlight: Promise<CircuitState> | null = null;

  constructor(
    private readonly fetchEvidence: (signal: AbortSignal) => Promise<UsageEvidenceSnapshot>,
    private readonly opts: {
      expectedMonth: () => string;
      ceilingReads?: number;
      refreshIntervalMs?: number;
      timeoutMs?: number;
      maxStaleMs?: number;
      failureBackoffMs?: number;
      now?: () => number;
      allowHistoricalPartial?: boolean;
    },
  ) {}

  async check(): Promise<CircuitState> {
    const now = this.opts.now?.() ?? Date.now();
    const maxStale = this.opts.maxStaleMs ?? USAGE_MAX_STALE_WINDOW_MS;
    const ceiling = this.opts.ceilingReads ?? MONTHLY_PLANNING_READ_CEILING;

    if (
      this.lastHealthyAt !== null &&
      now < this.nextRefreshAt &&
      now - this.lastHealthyAt <= maxStale &&
      (this.lastRowsRead ?? 0) < ceiling
    ) {
      return {
        allowed: true,
        lastHealthyAt: this.lastHealthyAt,
        rowsRead: this.lastRowsRead,
      };
    }

    if (now < this.backoffUntil) {
      return {
        allowed: false,
        reason: "CIRCUIT_BACKOFF",
        lastHealthyAt: this.lastHealthyAt,
        rowsRead: this.lastRowsRead,
      };
    }

    if (this.inFlight) {
      return this.inFlight;
    }

    const task = this.refresh(now).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = task;
    return task;
  }

  private async refresh(now: number): Promise<CircuitState> {
    const timeoutMs = this.opts.timeoutMs ?? USAGE_REFRESH_TIMEOUT_MS;
    const refreshInterval = this.opts.refreshIntervalMs ?? USAGE_REFRESH_INTERVAL_MS;
    const backoffMs = this.opts.failureBackoffMs ?? USAGE_FAILURE_BACKOFF_MS;
    const ceiling = this.opts.ceilingReads ?? MONTHLY_PLANNING_READ_CEILING;

    try {
      const ev = await this.fetchEvidence(AbortSignal.timeout(timeoutMs));
      if (!ev || typeof ev !== "object") throw Error("MISSING_EVIDENCE");
      if (ev.month !== this.opts.expectedMonth()) throw Error("MONTH_MISMATCH");
      if (
        !Number.isSafeInteger(ev.rowsRead) ||
        ev.rowsRead < 0 ||
        !Number.isSafeInteger(ev.partialEventCount) ||
        ev.partialEventCount < 0
      ) {
        throw Error("MALFORMED_COUNTERS");
      }
      if (ev.truncated) throw Error("TRUNCATED_EVIDENCE");
      if (!Array.isArray(ev.partialEvents) || ev.partialEvents.length !== ev.partialEventCount) {
        throw Error("PARTIAL_EVENT_MISMATCH");
      }
      let sumPartials = 0;
      for (const p of ev.partialEvents) {
        if (!p || !Number.isSafeInteger(p.rowsRead) || p.rowsRead < 0) {
          throw Error("MALFORMED_PARTIAL");
        }
        sumPartials += p.rowsRead;
        if (
          !this.opts.allowHistoricalPartial ||
          p.requestId !== HISTORICAL_PARTIAL_REQUEST_ID ||
          p.rowsRead !== HISTORICAL_PARTIAL_READS
        ) {
          throw Error("UNEXPECTED_PARTIAL_EVENT");
        }
      }
      if (sumPartials > ev.rowsRead) throw Error("INCONSISTENT_TOTALS");
      if (ev.rowsRead >= ceiling) throw Error("CEILING_EXCEEDED");

      this.lastHealthyAt = now;
      this.lastRowsRead = ev.rowsRead;
      this.nextRefreshAt = now + refreshInterval;
      this.backoffUntil = 0;
      return { allowed: true, lastHealthyAt: now, rowsRead: ev.rowsRead };
    } catch (error: any) {
      const reason = error instanceof Error ? error.message : "REFRESH_FAILED";
      this.backoffUntil = now + backoffMs;
      return {
        allowed: false,
        reason,
        lastHealthyAt: this.lastHealthyAt,
        rowsRead: this.lastRowsRead,
      };
    }
  }
}

export type DecemberBrowsePolicy = {
  schema: string;
  enabled: boolean;
  month: string;
  expiresAt: string;
  monthlyThresholdReads: number;
  planningMarginReads: number;
  allowedHistoricalPartial: {
    requestId: string;
    recordedReads: number;
  };
};

export function validateDecemberBrowsePolicy(
  policy: DecemberBrowsePolicy,
  evidence: UsageEvidenceSnapshot,
  now: Date | string,
): { allowed: boolean; reason?: string } {
  if (!policy || policy.schema !== "december-public-browse-policy-v1") {
    return { allowed: false, reason: "INVALID_POLICY_SCHEMA" };
  }
  if (!policy.enabled) {
    return { allowed: false, reason: "POLICY_DISABLED" };
  }
  const nowMs = typeof now === "string" ? Date.parse(now) : now.getTime();
  const expMs = Date.parse(policy.expiresAt);
  if (!Number.isFinite(nowMs) || !Number.isFinite(expMs) || nowMs >= expMs) {
    return { allowed: false, reason: "POLICY_EXPIRED" };
  }
  if (evidence.month !== policy.month) {
    return { allowed: false, reason: "POLICY_MONTH_MISMATCH" };
  }
  if (evidence.truncated || !Array.isArray(evidence.partialEvents)) {
    return { allowed: false, reason: "INVALID_EVIDENCE" };
  }
  for (const p of evidence.partialEvents) {
    if (
      p.requestId !== policy.allowedHistoricalPartial.requestId ||
      p.rowsRead !== policy.allowedHistoricalPartial.recordedReads
    ) {
      return { allowed: false, reason: "UNEXPECTED_PARTIAL_EVENT" };
    }
  }
  if (
    evidence.rowsRead + policy.planningMarginReads >=
    policy.monthlyThresholdReads
  ) {
    return { allowed: false, reason: "THRESHOLD_EXCEEDED" };
  }
  return { allowed: true };
}
