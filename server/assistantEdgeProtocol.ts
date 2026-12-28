/**
 * Edge MCP Protocol Adapter & Supabase OAuth Store Adapter (Phase R5B).
 *
 * - Zero Node imports, zero @modelcontextprotocol/server, zero zod.
 * - Connects dependency-free edgeProtocol.ts to internalCatalogueDispatch.ts.
 * - Provides portable createSupabaseOAuthStore() for Workers / edge runtimes.
 */

import { createEdgeProtocolHandler } from "../src/mcp/edgeProtocol.ts";
import type { OAuthStore } from "../src/mcp/oauthRouter.ts";
import type { GatewayEnv } from "./catalogueGatewayCore.ts";
import {
  createInternalCatalogueDispatch,
  type InternalGatewayFn,
} from "./internalCatalogueDispatch.ts";
import type { ProtocolHandlerFn } from "./assistantProtocol.ts";

export function createEdgeMcpProtocolLoader(options: {
  handleCatalogue: InternalGatewayFn;
  env: () => GatewayEnv;
  origin: string;
  clock?: () => number;
}): {
  loadProtocol: () => Promise<ProtocolHandlerFn>;
  getInternalInvocationCount: () => number;
} {
  let dispatchRef:
    | ReturnType<typeof createInternalCatalogueDispatch>
    | undefined;

  const loadProtocol = async (): Promise<ProtocolHandlerFn> => {
    dispatchRef ??= createInternalCatalogueDispatch({
      handleCatalogue: options.handleCatalogue,
      env: options.env,
      origin: options.origin,
      ...(options.clock ? { clock: options.clock } : {}),
    });
    const handleRpc = createEdgeProtocolHandler(dispatchRef);

    return async (request, _context, validatedPacket) => {
      const clientIp = request.headers.get("cf-connecting-ip");
      return handleRpc(request, validatedPacket, clientIp);
    };
  };

  return {
    loadProtocol,
    getInternalInvocationCount: () => dispatchRef?.getInvocationCount() ?? 0,
  };
}

/**
 * Portable OAuth RPC adapter matching server/assistant.ts contract.
 * Fails closed when Supabase URL or anon key is missing/invalid.
 */
export function createSupabaseOAuthStore(params: {
  supabaseUrl: string | undefined;
  supabaseAnonKey: string | undefined;
  fetcher?: typeof fetch;
}): OAuthStore {
  const fetcher = params.fetcher ?? fetch;
  return {
    async call(action, input, token) {
      const project = params.supabaseUrl?.trim() ?? "";
      const key = params.supabaseAnonKey?.trim() ?? "";
      if (!project || !key) {
        throw new Error("OAUTH_BACKEND_NOT_CONFIGURED");
      }
      const url = new URL("/rest/v1/rpc/mcp_oauth", project);
      if (url.protocol !== "https:" || !url.hostname.endsWith(".supabase.co")) {
        throw new Error("INVALID_ACCOUNT_BACKEND");
      }
      const response = await fetcher(url, {
        method: "POST",
        headers: {
          apikey: key,
          authorization: `Bearer ${token ?? key}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ p_action: action, p_input: input }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error("ACCOUNT_BACKEND_UNAVAILABLE");
      }
      return response.json();
    },
  };
}
