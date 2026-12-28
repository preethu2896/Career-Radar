/**
 * Lightweight zero-SDK MCP discovery & OAuth metadata handler (Phase R5A).
 *
 * - ZERO imports of @modelcontextprotocol/server, zod, or tool runtime.
 * - Preserves exact issuer, resource, scope, and authorization server contracts.
 * - Uses exact route allowlist; unknown routes return null so callers respond 404 no-store.
 */

export const MCP_SCOPE = "catalogue:read";

export const MCP_SECURITY_HEADERS: Record<string, string> = {
  "cache-control": "no-store",
  pragma: "no-cache",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

export const MCP_PUBLIC_CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers":
    "Content-Type,Authorization,MCP-Protocol-Version",
  "access-control-expose-headers": "WWW-Authenticate",
};

export function validateMcpOrigin(origin: string): URL {
  const issuer = new URL(origin);
  if (
    issuer.origin !== origin ||
    issuer.username ||
    issuer.password ||
    !(
      issuer.protocol === "https:" ||
      (issuer.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(issuer.hostname))
    )
  ) {
    throw new Error("Invalid canonical MCP origin");
  }
  return issuer;
}

export function mcpJsonResponse(
  value: unknown,
  status = 200,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      ...MCP_SECURITY_HEADERS,
      "content-type": "application/json",
      ...extra,
    },
  });
}

export function isDiscoveryRoute(route: string, url: URL): boolean {
  return (
    route === "/.well-known/oauth-protected-resource" ||
    route === "/.well-known/oauth-protected-resource/mcp" ||
    route === "/.well-known/oauth-authorization-server" ||
    (route === "/api/assistant" && url.searchParams.get("action") === "setup")
  );
}

/**
 * Handles OPTIONS preflight and exact discovery metadata endpoints WITHOUT
 * loading the MCP SDK or authenticated tool runtime.
 * Returns null if the route does not match discovery.
 */
export function handleDiscoveryRequest(
  request: Request,
  options: { origin: string; enabled: boolean },
): Response | null {
  const issuer = validateMcpOrigin(options.origin);
  const resource = `${issuer.origin}/mcp`;
  const url = new URL(request.url);
  const route = url.searchParams.get("route") ?? url.pathname;

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...MCP_SECURITY_HEADERS, ...MCP_PUBLIC_CORS_HEADERS },
    });
  }

  if (
    route === "/.well-known/oauth-protected-resource" ||
    route === "/.well-known/oauth-protected-resource/mcp"
  ) {
    return request.method === "GET"
      ? mcpJsonResponse(
          {
            resource,
            authorization_servers: [issuer.origin],
            scopes_supported: [MCP_SCOPE],
            bearer_methods_supported: ["header"],
          },
          200,
          MCP_PUBLIC_CORS_HEADERS,
        )
      : mcpJsonResponse({ error: "method_not_allowed" }, 405);
  }

  if (route === "/.well-known/oauth-authorization-server") {
    const oauth = (path: string) => `${issuer.origin}/oauth/${path}`;
    return request.method === "GET"
      ? mcpJsonResponse(
          {
            issuer: issuer.origin,
            authorization_endpoint: oauth("authorize"),
            token_endpoint: oauth("token"),
            registration_endpoint: oauth("register"),
            revocation_endpoint: oauth("revoke"),
            response_types_supported: ["code"],
            grant_types_supported: ["authorization_code", "refresh_token"],
            token_endpoint_auth_methods_supported: ["none"],
            code_challenge_methods_supported: ["S256"],
            scopes_supported: [MCP_SCOPE],
          },
          200,
          MCP_PUBLIC_CORS_HEADERS,
        )
      : mcpJsonResponse({ error: "method_not_allowed" }, 405);
  }

  if (
    route === "/api/assistant" &&
    url.searchParams.get("action") === "setup"
  ) {
    return request.method === "GET"
      ? mcpJsonResponse({ enabled: options.enabled, endpoint: resource })
      : mcpJsonResponse({ error: "method_not_allowed" }, 405);
  }

  return null;
}
