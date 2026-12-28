/**
 * Cloudflare Worker entrypoint with Static Assets (Reconstructed Phase R4A, 2026-12-28).
 *
 * - Zero Node-only imports; Web Standard Request/Response.
 * - Preserves Zipora completely (separate worker name & bindings).
 * - Does NOT deploy or create live R2/KV/D1 resources.
 * - Full sharded V2 R2 fallback belongs to R4B.
 * - Lightweight edge MCP optimization belongs to R5A.
 */

import {
  createCatalogueGateway,
  type GatewayDeps,
  type GatewayEnv,
} from "./catalogueGatewayCore.ts";

export type R2ObjectLike = {
  text: () => Promise<string>;
  json: <T = unknown>() => Promise<T>;
  arrayBuffer: () => Promise<ArrayBuffer>;
};

export type R2BucketLike = {
  get: (key: string) => Promise<R2ObjectLike | null>;
  head: (key: string) => Promise<{ size: number; etag?: string } | null>;
};

export type WorkerEnv = GatewayEnv & {
  ASSETS: { fetch: typeof fetch };
  /** Explicit private R2 binding preparation (no live bucket created in R4A). */
  CATALOGUE_ARCHIVE?: R2BucketLike;
  CAREERRADAR_MCP_ENABLED?: string;
  CAREERRADAR_CF_ENV?: "staging" | "production";
};

export type WorkerRouteHandlers = {
  assistant?: (request: Request, env: WorkerEnv) => Promise<Response>;
  usage?: (request: Request, env: WorkerEnv) => Promise<Response>;
  alerts?: (request: Request, env: WorkerEnv) => Promise<Response>;
  purge?: (request: Request, env: WorkerEnv) => Promise<Response>;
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

export function createCloudflareWorker(
  options: {
    gatewayDeps?: GatewayDeps;
    routes?: WorkerRouteHandlers;
  } = {},
) {
  const handleCatalogue = createCatalogueGateway(options.gatewayDeps);

  return {
    async fetch(request: Request, env: WorkerEnv): Promise<Response> {
      const url = new URL(request.url);
      const { pathname } = url;

      // 1. Public catalogue gateway (uses trusted Cloudflare cf-connecting-ip only).
      if (pathname === "/api/catalogue") {
        const trustedIp = request.headers.get("cf-connecting-ip");
        return handleCatalogue(request, env, trustedIp);
      }

      // 2. MCP / OAuth / Discovery routes (lightweight edge optimization deferred to R5A).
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
        return noStoreJson(
          {
            error: "Assistant API handler not bound in this Worker preview.",
            code: "ASSISTANT_UNAVAILABLE",
          },
          503,
        );
      }

      // 3. Operational API routes.
      if (pathname === "/api/catalogue-usage") {
        return options.routes?.usage
          ? options.routes.usage(request, env)
          : noStoreJson({ error: "Usage endpoint not bound." }, 503);
      }
      if (pathname === "/api/catalogue-alerts") {
        return options.routes?.alerts
          ? options.routes.alerts(request, env)
          : noStoreJson({ error: "Alerts endpoint not bound." }, 503);
      }
      if (pathname === "/api/catalogue-purge") {
        return options.routes?.purge
          ? options.routes.purge(request, env)
          : noStoreJson({ error: "Purge endpoint not bound." }, 503);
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
