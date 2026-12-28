/**
 * Cloudflare Worker entrypoint with Static Assets (Phase R5B, 2026-12-28).
 *
 * - Zero Node-only imports; ZERO @modelcontextprotocol/server; ZERO zod.
 * - Wires Sharded V2 Private R2 fallback via adaptCloudflareR2Bucket().
 * - Wires CatalogueUsageCircuitBreaker via createUsageEvidenceFetcher() +
 *   optional CAREERRADAR_REQUIRE_USAGE_EVIDENCE fail-closed switch.
 * - Wires portable operational API handlers (/api/catalogue-{usage,alerts,purge}).
 * - Wires lightweight zero-SDK discovery & OAuth 2.1 router (src/mcp/discovery.ts,
 *   src/mcp/oauthRouter.ts) via server/assistantCore.ts.
 * - Wires dependency-free edge MCP protocol (src/mcp/edgeProtocol.ts) +
 *   internal in-process catalogue dispatch (server/internalCatalogueDispatch.ts)
 *   directly into authenticated /mcp execution (ZERO external self-fetch!).
 * - Disables public CDN caching on emergency fallback responses (fallbackCdnCache: false).
 * - Preserves Zipora completely (separate worker name & bindings).
 * - Does NOT deploy or create live R2/KV/D1 resources.
 */

import {
  CatalogueUsageCircuitBreaker,
} from "../supabase/functions/_shared/catalogueOriginSecurity.ts";
import {
  adaptCloudflareR2Bucket,
  createShardedFallbackV2Reader,
  type CloudflareR2BucketLike,
} from "./catalogueFallbackV2.ts";
import {
  createCatalogueGateway,
  type GatewayDeps,
  type GatewayEnv,
} from "./catalogueGatewayCore.ts";
import {
  createPortableAlertsHandler,
  createPortablePurgeHandler,
  createPortableUsageHandler,
  createUsageEvidenceFetcher,
  type OpsEnv,
} from "./catalogueOpsCore.ts";
import {
  createAssistantCore,
  type AssistantCoreOptions,
} from "./assistantCore.ts";
import {
  createEdgeMcpProtocolLoader,
  createSupabaseOAuthStore,
} from "./assistantEdgeProtocol.ts";
import type { OAuthStore } from "../src/mcp/oauthRouter.ts";

export type WorkerEnv = GatewayEnv &
  OpsEnv & {
    ASSETS: { fetch: typeof fetch };
    /** Private R2 fallback binding (no live bucket created in R5B). */
    CATALOGUE_ARCHIVE?: CloudflareR2BucketLike;
    /** Server-only HMAC secret (min 32 chars) for sharded V2 fallback cursors. */
    CATALOGUE_FALLBACK_CURSOR_SECRET?: string;
    /** Optional usage evidence RPC URL & server-only token for circuit breaker. */
    USAGE_EVIDENCE_RPC_URL?: string;
    CATALOGUE_USAGE_SECRET?: string;
    CAREERRADAR_REQUIRE_USAGE_EVIDENCE?: string;
    /** OAuth RPC backend configuration (fails closed when unset). */
    VITE_SUPABASE_URL?: string;
    VITE_SUPABASE_ANON_KEY?: string;
    /** Assistant / MCP configuration (disabled by default). */
    CAREERRADAR_MCP_ENABLED?: string;
    CAREERRADAR_MCP_ORIGIN?: string;
    CAREERRADAR_MCP_ALLOWED_ORIGINS?: string;
    CAREERRADAR_CF_ENV?: "staging" | "production";
  };

export type WorkerRouteHandlers = {
  assistant?: (request: Request, env: WorkerEnv) => Promise<Response>;
  usage?: (request: Request, env: WorkerEnv) => Promise<Response>;
  alerts?: (request: Request, env: WorkerEnv) => Promise<Response>;
  purge?: (request: Request, env: WorkerEnv) => Promise<Response>;
};

export type WorkerOpsDeps = {
  usage?: Parameters<typeof createPortableUsageHandler>[0];
  alerts?: Parameters<typeof createPortableAlertsHandler>[0];
  purge?: Parameters<typeof createPortablePurgeHandler>[0];
};

function isDynamicPrefix(pathname: string): boolean {
  return (
    pathname === "/mcp" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/oauth/") ||
    pathname.startsWith("/.well-known/")
  );
}

function noStoreJson(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

function currentUtcMonth(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 7);
}

export function createCloudflareWorker(
  options: {
    gatewayDeps?: GatewayDeps;
    routes?: WorkerRouteHandlers;
    opsDeps?: WorkerOpsDeps;
    assistantStore?: OAuthStore;
    loadProtocol?: AssistantCoreOptions["loadProtocol"];
  } = {},
) {
  const defaultUsageHandler = createPortableUsageHandler(options.opsDeps?.usage);
  const defaultAlertsHandler = createPortableAlertsHandler(options.opsDeps?.alerts);
  const defaultPurgeHandler = createPortablePurgeHandler(options.opsDeps?.purge);

  let boundBucket: CloudflareR2BucketLike | undefined;
  let boundCursorSecret: string | undefined;
  let boundFallbackReader:
    | ReturnType<typeof createShardedFallbackV2Reader>
    | undefined;
  let boundEvidenceKey: string | undefined;
  let boundBreaker: CatalogueUsageCircuitBreaker | undefined;
  let boundRequireEvidence: boolean | undefined;
  let boundGateway:
    | ReturnType<typeof createCatalogueGateway>
    | undefined;
  let boundAssistantKey: string | undefined;
  let boundAssistant: ReturnType<typeof createAssistantCore> | undefined;
  let boundEdgeLoader:
    | ReturnType<typeof createEdgeMcpProtocolLoader>
    | undefined;
  let latestEnv: WorkerEnv | undefined;

  function resolveGateway(env: WorkerEnv) {
    latestEnv = env;
    const nowFn = options.gatewayDeps?.now ?? (() => Date.now());
    const needsFallback =
      !options.gatewayDeps?.fallback && Boolean(env.CATALOGUE_ARCHIVE);
    if (
      needsFallback &&
      (boundBucket !== env.CATALOGUE_ARCHIVE ||
        boundCursorSecret !== env.CATALOGUE_FALLBACK_CURSOR_SECRET)
    ) {
      boundBucket = env.CATALOGUE_ARCHIVE;
      boundCursorSecret = env.CATALOGUE_FALLBACK_CURSOR_SECRET;
      boundFallbackReader = createShardedFallbackV2Reader({
        bucket: adaptCloudflareR2Bucket(env.CATALOGUE_ARCHIVE!),
        cursorSecret: env.CATALOGUE_FALLBACK_CURSOR_SECRET,
        now: nowFn,
      });
      boundGateway = undefined;
    }

    const evidenceKey =
      !options.gatewayDeps?.usageBreaker &&
      env.USAGE_EVIDENCE_RPC_URL &&
      env.CATALOGUE_USAGE_SECRET
        ? `${env.USAGE_EVIDENCE_RPC_URL}|${env.CATALOGUE_USAGE_SECRET.length}`
        : undefined;

    if (evidenceKey && boundEvidenceKey !== evidenceKey) {
      boundEvidenceKey = evidenceKey;
      const fetcher = createUsageEvidenceFetcher({
        endpointUrl: env.USAGE_EVIDENCE_RPC_URL!,
        bearerToken: env.CATALOGUE_USAGE_SECRET!,
        month: () => currentUtcMonth(nowFn()),
        ...(options.gatewayDeps?.fetcher
          ? { fetcher: options.gatewayDeps.fetcher }
          : {}),
      });
      boundBreaker = new CatalogueUsageCircuitBreaker(fetcher, {
        expectedMonth: () => currentUtcMonth(nowFn()),
        now: nowFn,
      });
      boundGateway = undefined;
    }

    // Always fail closed in real Worker deployments: missing, malformed, or
    // CAREERRADAR_REQUIRE_USAGE_EVIDENCE="false" env vars cannot disable mandatory
    // usage evidence. Only explicit code-level injection in isolated tests opts out.
    const requireUsageEvidence =
      options.gatewayDeps?.requireUsageEvidence ?? true;

    if (boundRequireEvidence !== requireUsageEvidence) {
      boundRequireEvidence = requireUsageEvidence;
      boundGateway = undefined;
    }

    if (!boundGateway) {
      const deps: GatewayDeps = {
        fallbackCdnCache: false,
        requireUsageEvidence,
        ...options.gatewayDeps,
      };
      if (!deps.fallback && boundFallbackReader) {
        const reader = boundFallbackReader;
        deps.fallback = (url) => reader.read(url);
      }
      if (!deps.usageBreaker && boundBreaker) {
        deps.usageBreaker = boundBreaker;
      }
      boundGateway = createCatalogueGateway(deps);
    }

    return boundGateway;
  }

  function resolveAssistant(env: WorkerEnv, requestUrl: URL) {
    latestEnv = env;
    const origin =
      env.CAREERRADAR_MCP_ORIGIN?.trim() || requestUrl.origin;
    const enabled = env.CAREERRADAR_MCP_ENABLED === "true";
    const allowedOrigins = (env.CAREERRADAR_MCP_ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    const cacheKey = `${origin}|${enabled}|${allowedOrigins.join(",")}`;

    if (!boundAssistant || boundAssistantKey !== cacheKey) {
      boundAssistantKey = cacheKey;
      const nowFn = options.gatewayDeps?.now ?? (() => Date.now());
      const store =
        options.assistantStore ??
        createSupabaseOAuthStore({
          supabaseUrl: env.VITE_SUPABASE_URL,
          supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY,
        });

      let protocolLoader = options.loadProtocol;
      if (!protocolLoader) {
        boundEdgeLoader = createEdgeMcpProtocolLoader({
          handleCatalogue: (req, gEnv, ip) =>
            resolveGateway(latestEnv ?? env)(req, gEnv, ip),
          env: () => latestEnv ?? env,
          origin,
          clock: nowFn,
        });
        protocolLoader = boundEdgeLoader.loadProtocol;
      }

      boundAssistant = createAssistantCore({
        origin,
        enabled,
        allowedOrigins,
        store,
        loadProtocol: protocolLoader,
        now: nowFn,
      });
    }
    return boundAssistant;
  }

  return {
    getInternalCatalogueInvocations: () =>
      boundEdgeLoader?.getInternalInvocationCount() ?? 0,
    isProtocolInitialized: () =>
      boundAssistant?.isProtocolInitialized() ?? false,
    async fetch(request: Request, env: WorkerEnv): Promise<Response> {
      const url = new URL(request.url);
      const { pathname } = url;

      // 1. Public catalogue gateway (trusted Cloudflare cf-connecting-ip only).
      if (pathname === "/api/catalogue") {
        const trustedIp = request.headers.get("cf-connecting-ip");
        return resolveGateway(env)(request, env, trustedIp);
      }

      // 2. Lightweight MCP discovery, OAuth 2.1 + PKCE, and dependency-free /mcp execution.
      if (
        pathname === "/api/assistant" ||
        pathname === "/mcp" ||
        pathname.startsWith("/.well-known/oauth-") ||
        pathname === "/oauth/register" ||
        pathname === "/oauth/authorize" ||
        pathname === "/oauth/token" ||
        pathname === "/oauth/revoke"
      ) {
        if (options.routes?.assistant) {
          return options.routes.assistant(request, env);
        }
        const trustedIp = request.headers.get("cf-connecting-ip");
        return resolveAssistant(env, url).handle(request, trustedIp);
      }

      // 3. Operational API routes (portable zero-Node handlers).
      if (pathname === "/api/catalogue-usage") {
        return options.routes?.usage
          ? options.routes.usage(request, env)
          : defaultUsageHandler(request, env);
      }
      if (pathname === "/api/catalogue-alerts") {
        return options.routes?.alerts
          ? options.routes.alerts(request, env)
          : defaultAlertsHandler(request, env);
      }
      if (pathname === "/api/catalogue-purge") {
        return options.routes?.purge
          ? options.routes.purge(request, env)
          : defaultPurgeHandler(request, env);
      }

      // 4. Unknown dynamic API / OAuth / well-known routes MUST fail truthfully with no-store.
      if (isDynamicPrefix(pathname)) {
        return noStoreJson({ error: "Not found" }, 404);
      }

      // 5. Ordinary static assets bypass backend logic.
      const assetResponse = await env.ASSETS.fetch(request);
      if (assetResponse.status !== 404) {
        return assetResponse;
      }

      // 6. SPA fallback only for non-file navigation GET requests.
      if (
        request.method === "GET" &&
        !pathname.includes(".") &&
        (request.headers.get("accept")?.includes("text/html") ?? true)
      ) {
        const indexReq = new Request(
          new URL("/index.html", url.origin).toString(),
          { method: "GET", headers: request.headers },
        );
        return env.ASSETS.fetch(indexReq);
      }

      return assetResponse;
    },
  };
}

export default createCloudflareWorker();
