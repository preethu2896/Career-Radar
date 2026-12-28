/**
 * Portable zero-Node lightweight assistant core (Phase R5A).
 *
 * Composes:
 * 1. Zero-SDK discovery & OAuth metadata (src/mcp/discovery.ts)
 * 2. Zero-SDK OAuth 2.1 + PKCE S256 router (src/mcp/oauthRouter.ts)
 * 3. Bounded per-isolate MCP client rate limiter (IPv4 / IPv6 /64, fail-closed)
 * 4. 64 KiB streaming body limiter & fatal UTF-8 / JSON-RPC 2.0 validator
 * 5. Single-flight lazy authenticated protocol runtime (server/assistantProtocol.ts)
 *
 * Full dependency-free edge MCP protocol rewrite belongs to Phase R5B.
 */

import { BoundedOriginRateLimiter } from "../supabase/functions/_shared/catalogueOriginSecurity.ts";
import {
  BodyLimitError,
  MCP_MAX_BODY_BYTES,
  parseBoundedJson,
} from "../src/mcp/bodyLimit.ts";
import {
  MCP_PUBLIC_CORS_HEADERS,
  MCP_SCOPE,
  handleDiscoveryRequest,
  mcpJsonResponse,
  validateMcpOrigin,
} from "../src/mcp/discovery.ts";
import {
  extractBearerToken,
  handleOAuthRequest,
  type OAuthStore,
} from "../src/mcp/oauthRouter.ts";
import {
  createLazyProtocolHandler,
  validateJsonRpcPacket,
  type ProtocolHandlerFn,
} from "./assistantProtocol.ts";

export type AssistantCoreOptions = {
  origin: string;
  enabled: boolean;
  allowedOrigins?: string[];
  store: OAuthStore;
  loadProtocol?: () => Promise<ProtocolHandlerFn>;
  rateLimiter?: BoundedOriginRateLimiter;
  now?: () => number;
};

export function createAssistantCore(options: AssistantCoreOptions) {
  const issuer = validateMcpOrigin(options.origin);
  const resource = `${issuer.origin}/mcp`;
  const rateLimiter =
    options.rateLimiter ?? new BoundedOriginRateLimiter(60, 60_000, 2048);
  const nowFn = options.now ?? (() => Date.now());
  const lazyProtocol = options.loadProtocol
    ? createLazyProtocolHandler(options.loadProtocol)
    : undefined;

  return {
    isProtocolInitialized: () => lazyProtocol?.isInitialized() ?? false,
    async handle(request: Request, clientIp?: string | null): Promise<Response> {
      // 1. Lightweight discovery & OPTIONS preflight (never loads protocol/SDK).
      const discovery = handleDiscoveryRequest(request, {
        origin: options.origin,
        enabled: options.enabled,
      });
      if (discovery) return discovery;

      // 2. Fail closed when assistant is disabled.
      if (!options.enabled) {
        return mcpJsonResponse(
          {
            error: "temporarily_unavailable",
            message: "Assistant connections are not enabled yet.",
          },
          503,
        );
      }

      const url = new URL(request.url);
      const route = url.searchParams.get("route") ?? url.pathname;

      // 3. Lightweight OAuth 2.1 + PKCE S256 & /api/assistant management routes.
      const oauthRes = await handleOAuthRequest(request, {
        origin: options.origin,
        store: options.store,
      });
      if (oauthRes) return oauthRes;

      // 4. Authenticated /mcp route.
      if (route === "/mcp") {
        const callerOrigin = request.headers.get("origin");
        if (
          callerOrigin &&
          ![issuer.origin, ...(options.allowedOrigins ?? [])].includes(
            callerOrigin,
          )
        ) {
          return mcpJsonResponse({ error: "origin_not_allowed" }, 403);
        }

        // Per-isolate bounded client rate limit (does not affect other clients).
        const rateCheck = rateLimiter.check(clientIp ?? null, nowFn(), true);
        if (!rateCheck.allowed) {
          return mcpJsonResponse(
            {
              error:
                rateCheck.reason === "CAPACITY_EXHAUSTED"
                  ? "temporarily_unavailable"
                  : "slow_down",
            },
            rateCheck.reason === "CAPACITY_EXHAUSTED" ? 503 : 429,
            { "retry-after": String(rateCheck.retryAfterSeconds) },
          );
        }

        const challenge = () =>
          mcpJsonResponse(
            { error: "invalid_token" },
            401,
            {
              "www-authenticate": `Bearer resource_metadata="${issuer.origin}/.well-known/oauth-protected-resource", scope="${MCP_SCOPE}"`,
              ...MCP_PUBLIC_CORS_HEADERS,
            },
          );

        const token = extractBearerToken(request);
        if (!token || !/^[0-9a-f]{64}$/.test(token)) return challenge();

        let access: any;
        try {
          access = await options.store.call("validate", { token, resource });
        } catch {
          return mcpJsonResponse({ error: "temporarily_unavailable" }, 503);
        }
        if (access?.error) {
          return access.error === "slow_down"
            ? mcpJsonResponse({ error: "slow_down" }, 429, {
                "retry-after": "60",
              })
            : challenge();
        }

        let validatedPacket: Record<string, any> | null = null;
        if (request.method === "POST") {
          const contentType =
            request.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
          if (contentType !== "application/json") {
            return mcpJsonResponse(
              { error: "unsupported_media_type" },
              415,
            );
          }
          try {
            const parsed = await parseBoundedJson(request, MCP_MAX_BODY_BYTES);
            const checked = validateJsonRpcPacket(parsed);
            if (!checked.ok) {
              return mcpJsonResponse(checked.body, checked.status, MCP_PUBLIC_CORS_HEADERS);
            }
            validatedPacket = checked.packet;
          } catch (err) {
            if (err instanceof BodyLimitError) {
              return mcpJsonResponse({ error: err.code }, err.status);
            }
            return mcpJsonResponse({ error: "invalid_request" }, 400);
          }
        } else if (request.method !== "GET" && request.method !== "DELETE") {
          return mcpJsonResponse({ error: "method_not_allowed" }, 405);
        }

        if (!lazyProtocol) {
          return mcpJsonResponse(
            {
              error: "temporarily_unavailable",
              code: "PROTOCOL_RUNTIME_PENDING_R5B",
              message:
                "Discovery and OAuth are active; edge MCP protocol execution completes in Phase R5B.",
            },
            503,
          );
        }

        const result = await lazyProtocol(
          request,
          {
            token,
            clientId: access.client_id,
            scopes: [MCP_SCOPE],
            resource,
            userId: access.user_id,
            connectionId: access.connection_id,
          },
          validatedPacket,
        );
        const headers = new Headers(result.headers);
        for (const [k, v] of Object.entries(MCP_PUBLIC_CORS_HEADERS)) {
          headers.set(k, v);
        }
        headers.set("cache-control", "no-store");
        return new Response(result.body, { status: result.status, headers });
      }

      // 5. Unknown route -> truthful 404 no-store.
      return mcpJsonResponse({ error: "not_found" }, 404);
    },
  };
}
