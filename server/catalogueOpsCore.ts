/**
 * Portable operational API adapters & usage-evidence fetcher (Phase R4C, 2026-12-28).
 *
 * - Zero Node-only imports; runs identically in Cloudflare Workers, Deno, and Vercel Node.
 * - Constant-time bearer secret verification (fails closed: 503 if unset, 401 if mismatch).
 * - Strict streaming request body byte limits (4,096 B usage / 16,000 B alerts).
 * - Never exposes secrets, usage ledger contents, or alert credentials publicly.
 */

import type { UsageEvidenceSnapshot } from "../supabase/functions/_shared/catalogueUsageConstants.ts";

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

function jsonNoStore(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

export function constantTimeEqual(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  const max = Math.max(ab.length, bb.length);
  for (let i = 0; i < max; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0 && ab.length > 0;
}

function checkBearerAuth(
  request: Request,
  expectedSecret: string | undefined,
  notConfiguredCode: string,
): Response | null {
  const secret = expectedSecret?.trim() ?? "";
  if (!secret) {
    return jsonNoStore({ error: notConfiguredCode }, 503);
  }
  const authHeader = request.headers.get("authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return jsonNoStore({ error: "UNAUTHORIZED" }, 401);
  }
  const provided = authHeader.slice(7);
  if (!constantTimeEqual(secret, provided)) {
    return jsonNoStore({ error: "UNAUTHORIZED" }, 401);
  }
  return null;
}

async function readBoundedJson(request: Request, maxBytes: number): Promise<any> {
  if (!request.body) throw new Error("EMPTY_BODY");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("BODY_TOO_LARGE").catch(() => {});
        throw new Error("BODY_TOO_LARGE");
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
  return JSON.parse(dec.decode(out));
}

export type OpsEnv = {
  CATALOGUE_ALERT_SECRET?: string | undefined;
  CATALOGUE_CACHE_PURGE_SECRET?: string | undefined;
  TURSO_MONTHLY_READ_CAP?: string | undefined;
};

export function createPortableUsageHandler(
  deps: {
    recordUsage?: (event: unknown) => Promise<{
      duplicate: boolean;
      rowsRead: number;
      incomplete: boolean;
    }>;
    deliverAlert?: (message: string) => Promise<unknown>;
    now?: () => number;
  } = {},
) {
  let lastFailureAlert = 0;
  const nowFn = deps.now ?? (() => Date.now());

  return async function handleUsage(request: Request, env: OpsEnv): Promise<Response> {
    if (request.method !== "POST") {
      return jsonNoStore({ error: "METHOD_NOT_ALLOWED" }, 405);
    }
    const authError = checkBearerAuth(
      request,
      env.CATALOGUE_ALERT_SECRET,
      "NOT_CONFIGURED",
    );
    if (authError) return authError;
    if (!deps.recordUsage) {
      return jsonNoStore(
        { error: "USAGE_LEDGER_BACKEND_NOT_BOUND" },
        503,
      );
    }
    try {
      const event = await readBoundedJson(request, 4096);
      const result = await deps.recordUsage(event);
      return jsonNoStore(
        {
          accepted: true,
          duplicate: result.duplicate,
          rowsRead: result.rowsRead,
          incomplete: result.incomplete,
        },
        200,
      );
    } catch {
      const now = nowFn();
      if (deps.deliverAlert && now - lastFailureAlert > 600_000) {
        lastFailureAlert = now;
        try {
          await deps.deliverAlert(
            "CareerRadar usage ledger failed. Keep updates disabled and reconcile provider usage.",
          );
        } catch {}
      }
      return jsonNoStore(
        { error: "USAGE_LEDGER_UNAVAILABLE_RETRY_SAME_REQUEST_ID" },
        503,
      );
    }
  };
}

export function createPortableAlertsHandler(
  deps: {
    claim?: (month: string, level: number) => Promise<boolean>;
    sendBudgetAlert?: (summary: any, level: number | "test") => Promise<string>;
    sendOperationalAlert?: (operation: string, message: string) => Promise<string>;
  } = {},
) {
  return async function handleAlerts(request: Request, env: OpsEnv): Promise<Response> {
    if (request.method !== "POST") {
      return jsonNoStore({ error: "METHOD_NOT_ALLOWED" }, 405);
    }
    const authError = checkBearerAuth(
      request,
      env.CATALOGUE_ALERT_SECRET,
      "ALERT_ENDPOINT_NOT_CONFIGURED",
    );
    if (authError) return authError;

    let data: any;
    try {
      data = await readBoundedJson(request, 16_000);
    } catch {
      return jsonNoStore({ error: "INVALID_REQUEST" }, 400);
    }

    if (data?.operation !== undefined) {
      if (
        !["PURGE_FAILED", "LAUNCH_CAP", "USAGE_LEDGER_FAILURE"].includes(
          data.operation,
        ) ||
        typeof data.message !== "string" ||
        data.message.length > 1200
      ) {
        return jsonNoStore({ error: "INVALID_OPERATION_ALERT" }, 400);
      }
      if (!deps.sendOperationalAlert) {
        return jsonNoStore({ error: "ALERT_CHANNELS_NOT_CONFIGURED" }, 503);
      }
      try {
        const channel = await deps.sendOperationalAlert(data.operation, data.message);
        return jsonNoStore({ operation: data.operation, channel }, 200);
      } catch {
        return jsonNoStore({ error: "OPERATION_ALERT_FAILED" }, 503);
      }
    }

    if (data?.test !== true && !deps.claim) {
      return jsonNoStore({ error: "USE_WIRED_USAGE_LEDGER" }, 410);
    }
    const s = data?.summary;
    const cap = Number(env.TURSO_MONTHLY_READ_CAP ?? 500_000_000);
    if (
      !s ||
      typeof s.month !== "string" ||
      !/^\d{4}-\d{2}$/.test(s.month) ||
      s.cap !== cap ||
      !Number.isSafeInteger(s.rowsRead) ||
      s.rowsRead < 0 ||
      !Array.isArray(s.topEndpoints) ||
      s.topEndpoints.length > 3 ||
      s.topEndpoints.some(
        (e: any) =>
          typeof e?.endpoint !== "string" ||
          !/^[a-z0-9_/-]{1,80}$/.test(e.endpoint) ||
          !Number.isSafeInteger(e?.rowsRead) ||
          e.rowsRead < 0,
      )
    ) {
      return jsonNoStore({ error: "INVALID_SUMMARY" }, 400);
    }
    if (!deps.sendBudgetAlert) {
      return jsonNoStore({ error: "ALERT_CHANNELS_NOT_CONFIGURED" }, 503);
    }

    const percentage = (100 * s.rowsRead) / s.cap;
    try {
      if (data.test === true) {
        const channel = await deps.sendBudgetAlert({ ...s, percentage }, "test");
        return jsonNoStore(
          { test: true, channel, thresholdStateChanged: false },
          200,
        );
      }
      const delivered: Array<{ threshold: number; channel: string }> = [];
      for (const level of [50, 80, 95]) {
        if (percentage >= level && (await deps.claim!(s.month, level))) {
          const channel = await deps.sendBudgetAlert({ ...s, percentage }, level);
          delivered.push({ threshold: level, channel });
        }
      }
      return jsonNoStore(
        { month: s.month, rowsRead: s.rowsRead, delivered },
        200,
      );
    } catch {
      return jsonNoStore(
        { error: "ALERT_DELIVERY_OR_RECEIPT_FAILED_REVIEW_PENDING_CLAIM" },
        503,
      );
    }
  };
}

export function createPortablePurgeHandler(
  deps: {
    purge?: () => Promise<void>;
    prewarm?: () => Promise<unknown>;
  } = {},
) {
  return async function handlePurge(request: Request, env: OpsEnv): Promise<Response> {
    if (request.method !== "POST") {
      return jsonNoStore({}, 405);
    }
    const authError = checkBearerAuth(
      request,
      env.CATALOGUE_CACHE_PURGE_SECRET,
      "Purge not configured",
    );
    if (authError) return authError;
    if (!deps.purge) {
      return jsonNoStore({ error: "PURGE_RUNTIME_UNAVAILABLE" }, 503);
    }
    let purged = false;
    try {
      await deps.purge();
      purged = true;
      const warmed = deps.prewarm ? await deps.prewarm() : { ready: true };
      return jsonNoStore({ purged: true, prewarm: warmed }, 200);
    } catch (error: any) {
      const code =
        error instanceof Error && /^PREWARM_[A-Z_]+$/.test(error.message)
          ? error.message
          : "PURGE_OR_PREWARM_FAILED";
      return jsonNoStore(
        {
          purged,
          prewarm: { ready: false },
          code,
          error: "Purge or prewarm failed; retry remains required",
        },
        503,
      );
    }
  };
}

/**
 * Portable usage evidence fetcher for the get_catalogue_usage_evidence RPC contract.
 * Keeps secrets server-only and never leaks raw provider errors.
 */
export function createUsageEvidenceFetcher(params: {
  endpointUrl: string;
  bearerToken: string;
  month: () => string;
  baseline?: number;
  cap?: number;
  limit?: number;
  fetcher?: typeof fetch;
}): (signal: AbortSignal) => Promise<UsageEvidenceSnapshot> {
  const fetcher = params.fetcher ?? fetch;
  return async (signal: AbortSignal): Promise<UsageEvidenceSnapshot> => {
    const response = await fetcher(params.endpointUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${params.bearerToken}`,
      },
      body: JSON.stringify({
        p_month: params.month(),
        p_baseline: params.baseline ?? 0,
        p_cap: params.cap ?? 500_000_000,
        p_limit: params.limit ?? 50,
      }),
      signal,
    });
    if (!response.ok) {
      throw new Error(`EVIDENCE_HTTP_${response.status}`);
    }
    return (await response.json()) as UsageEvidenceSnapshot;
  };
}
