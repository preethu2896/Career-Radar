/**
 * Lightweight zero-SDK OAuth 2.1 + PKCE S256 router (Phase R5A).
 *
 * - ZERO imports of @modelcontextprotocol/server, zod, or tool runtime.
 * - Uses 16 KiB streaming body limits (OAUTH_MAX_BODY_BYTES).
 * - Preserves exact OAuth 2.1 redirect URI validation, resource/audience checks,
 *   PKCE S256 enforcement, revocation, and /api/assistant origin checks.
 * - Returns null for non-OAuth routes so callers dispatch /mcp or 404 no-store.
 */

import {
  BodyLimitError,
  OAUTH_MAX_BODY_BYTES,
  assertSafeJsonValue,
  readBoundedUtf8,
} from "./bodyLimit.ts";
import {
  MCP_PUBLIC_CORS_HEADERS,
  MCP_SECURITY_HEADERS,
  mcpJsonResponse,
  validateMcpOrigin,
} from "./discovery.ts";

export type OAuthStore = {
  call: (
    action: string,
    input: Record<string, unknown>,
    sessionToken?: string,
  ) => Promise<any>;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function extractBearerToken(request: Request): string | undefined {
  return /^Bearer ([^\s]{1,16384})$/i.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
}

export function validateSafeRedirectUri(value: string): string {
  const url = new URL(value);
  if (
    value.length > 2048 ||
    url.username ||
    url.password ||
    url.hash ||
    /[\s@#]/.test(value) ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    )
  ) {
    throw new Error("invalid_redirect_uri");
  }
  return value;
}

function oauthError(error: string): Response {
  const status =
    error === "slow_down"
      ? 429
      : error === "login_required" || error === "invalid_token"
        ? 401
        : error === "request_expired"
          ? 409
          : 400;
  return mcpJsonResponse(
    { error },
    status,
    error === "slow_down" ? { "retry-after": "60" } : {},
  );
}

async function parseOAuthBody(request: Request): Promise<Record<string, any>> {
  const type = request.headers.get("content-type")?.split(";")[0]?.trim();
  if (type !== "application/json" && type !== "application/x-www-form-urlencoded") {
    throw new Error("invalid_request");
  }
  const text = await readBoundedUtf8(request, OAUTH_MAX_BODY_BYTES);
  if (type === "application/json") {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("invalid_request");
    }
    assertSafeJsonValue(value, 0);
    return value as Record<string, any>;
  }
  const params = new URLSearchParams(text);
  for (const key of params.keys()) {
    if (params.getAll(key).length !== 1) throw new Error("invalid_request");
  }
  const obj = Object.fromEntries(params);
  assertSafeJsonValue(obj, 0);
  return obj;
}

export function isOAuthOrAssistantMgmtRoute(route: string): boolean {
  return (
    route === "/oauth/register" ||
    route === "/oauth/authorize" ||
    route === "/oauth/token" ||
    route === "/oauth/revoke" ||
    route === "/api/assistant"
  );
}

export async function handleOAuthRequest(
  request: Request,
  options: { origin: string; store: OAuthStore },
): Promise<Response | null> {
  const issuer = validateMcpOrigin(options.origin);
  const resource = `${issuer.origin}/mcp`;
  const url = new URL(request.url);
  const route = url.searchParams.get("route") ?? url.pathname;
  const callerOrigin = request.headers.get("origin");

  if (!isOAuthOrAssistantMgmtRoute(route)) {
    return null;
  }

  try {
    if (route === "/oauth/register") {
      if (request.method !== "POST") {
        return mcpJsonResponse({ error: "method_not_allowed" }, 405);
      }
      const input = await parseOAuthBody(request);
      if (
        !Array.isArray(input.redirect_uris) ||
        input.redirect_uris.length === 0 ||
        input.redirect_uris.length > 5
      ) {
        return oauthError("invalid_client_metadata");
      }
      for (const uri of input.redirect_uris) {
        if (typeof uri !== "string") throw new Error("invalid_redirect_uri");
        validateSafeRedirectUri(uri);
      }
      const value = await options.store.call("register", input);
      return value.error
        ? oauthError(value.error)
        : mcpJsonResponse(value, 201, MCP_PUBLIC_CORS_HEADERS);
    }

    if (route === "/oauth/authorize") {
      if (request.method !== "GET") {
        return mcpJsonResponse({ error: "method_not_allowed" }, 405);
      }
      for (const key of url.searchParams.keys()) {
        if (url.searchParams.getAll(key).length !== 1) {
          throw new Error("invalid_request");
        }
      }
      const input = Object.fromEntries(url.searchParams);
      delete input.route;
      if (input.resource !== resource) return oauthError("invalid_target");
      if (
        input.code_challenge_method !== undefined &&
        input.code_challenge_method !== "S256"
      ) {
        return oauthError("invalid_request");
      }
      validateSafeRedirectUri(input.redirect_uri ?? "");
      const value = await options.store.call("authorize", input);
      if (value.error) return oauthError(value.error);
      return new Response(null, {
        status: 302,
        headers: {
          ...MCP_SECURITY_HEADERS,
          location: `${issuer.origin}/connect/approve?request=${encodeURIComponent(value.request_id)}`,
        },
      });
    }

    if (route === "/oauth/token" || route === "/oauth/revoke") {
      if (request.method !== "POST") {
        return mcpJsonResponse({ error: "method_not_allowed" }, 405);
      }
      const input = await parseOAuthBody(request);
      if (route === "/oauth/revoke") {
        await options.store.call("revoke", input);
        return mcpJsonResponse({}, 200, MCP_PUBLIC_CORS_HEADERS);
      }
      if (input.resource !== resource) return oauthError("invalid_target");
      const action =
        input.grant_type === "authorization_code"
          ? "exchange"
          : input.grant_type === "refresh_token"
            ? "refresh"
            : null;
      if (!action) return oauthError("unsupported_grant_type");
      const value = await options.store.call(action, input);
      return value.error
        ? oauthError(value.error === "invalid_token" ? "invalid_grant" : value.error)
        : mcpJsonResponse(value, 200, MCP_PUBLIC_CORS_HEADERS);
    }

    if (route === "/api/assistant") {
      if (
        (callerOrigin && callerOrigin !== issuer.origin) ||
        (request.method === "POST" && callerOrigin !== issuer.origin)
      ) {
        return mcpJsonResponse({ error: "origin_not_allowed" }, 403);
      }
      const token = extractBearerToken(request);
      if (!token) return oauthError("login_required");
      const action = url.searchParams.get("action");
      if (request.method === "GET" && action === "connections") {
        const value = await options.store.call("connections", {}, token);
        return value.error ? oauthError(value.error) : mcpJsonResponse(value);
      }
      if (request.method === "GET" && action === "pending") {
        const id = url.searchParams.get("request") ?? "";
        if (!UUID_RE.test(id)) return oauthError("invalid_request");
        const value = await options.store.call("pending", { request_id: id }, token);
        return value.error ? oauthError(value.error) : mcpJsonResponse(value);
      }
      if (request.method !== "POST") {
        return mcpJsonResponse({ error: "method_not_allowed" }, 405);
      }
      const input = await parseOAuthBody(request);
      if (!["approve", "deny", "disconnect"].includes(input.action)) {
        return oauthError("invalid_request");
      }
      const id =
        input.action === "disconnect" ? input.connection_id : input.request_id;
      if (typeof id !== "string" || !UUID_RE.test(id)) {
        return oauthError("invalid_request");
      }
      const value = await options.store.call(input.action, input, token);
      if (value.error) return oauthError(value.error);
      if (input.action === "disconnect") return mcpJsonResponse(value);
      const destination = new URL(validateSafeRedirectUri(value.redirect_uri));
      if (value.state) destination.searchParams.set("state", value.state);
      if (value.denied) destination.searchParams.set("error", "access_denied");
      else destination.searchParams.set("code", value.code);
      return mcpJsonResponse({ redirect: destination.href });
    }

    return null;
  } catch (error) {
    if (error instanceof BodyLimitError) {
      return mcpJsonResponse({ error: error.code }, error.status);
    }
    if (
      error instanceof SyntaxError ||
      (error instanceof Error &&
        ["invalid_request", "invalid_redirect_uri", "Invalid URL"].includes(
          error.message,
        ))
    ) {
      return oauthError("invalid_request");
    }
    return mcpJsonResponse(
      {
        error: "temporarily_unavailable",
        message: "Assistant connection could not finish. Please retry later.",
      },
      503,
    );
  }
}
