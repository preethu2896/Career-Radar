/**
 * Lazy MCP protocol boundary & JSON-RPC 2.0 validator (Phase R5A).
 *
 * - Keeps discovery and OAuth metadata completely free of heavy protocol/SDK code.
 * - Single-flight lazy initialization for authenticated /mcp protocol runtime.
 * - Strict JSON-RPC 2.0 envelope validation (rejects batches, unsupported
 *   subscriptions, prototype pollution keys, and excessive nesting).
 * - Full dependency-free edge protocol rewrite belongs to Phase R5B.
 */

import { assertSafeJsonValue } from "../src/mcp/bodyLimit.ts";

export const SUPPORTED_MCP_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
] as const;

export const ALLOWED_MCP_METHODS = new Set([
  "initialize",
  "notifications/initialized",
  "notifications/cancelled",
  "ping",
  "tools/list",
  "tools/call",
]);

export type JsonRpcValidationResult =
  | { ok: true; packet: Record<string, any> }
  | { ok: false; status: number; body: Record<string, unknown> };

export function validateJsonRpcPacket(raw: unknown): JsonRpcValidationResult {
  if (Array.isArray(raw)) {
    return {
      ok: false,
      status: 400,
      body: {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32600,
          message: "Batch JSON-RPC requests are not supported.",
        },
      },
    };
  }
  if (!raw || typeof raw !== "object") {
    return {
      ok: false,
      status: 400,
      body: {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid JSON-RPC request envelope." },
      },
    };
  }

  try {
    assertSafeJsonValue(raw, 0);
  } catch (err: any) {
    return {
      ok: false,
      status: 400,
      body: {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: err?.message ?? "Unsafe JSON payload." },
      },
    };
  }

  const packet = raw as Record<string, any>;
  if (packet.jsonrpc !== "2.0" || typeof packet.method !== "string") {
    return {
      ok: false,
      status: 400,
      body: {
        jsonrpc: "2.0",
        id: packet.id ?? null,
        error: { code: -32600, message: "Invalid JSON-RPC 2.0 envelope." },
      },
    };
  }
  if (
    packet.id !== undefined &&
    packet.id !== null &&
    typeof packet.id !== "string" &&
    typeof packet.id !== "number"
  ) {
    return {
      ok: false,
      status: 400,
      body: {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid JSON-RPC request id." },
      },
    };
  }
  if (packet.method === "subscriptions/listen") {
    return {
      ok: false,
      status: 200,
      body: {
        jsonrpc: "2.0",
        id: packet.id ?? null,
        error: {
          code: -32601,
          message: "Subscriptions are not supported by this endpoint.",
        },
      },
    };
  }
  if (!ALLOWED_MCP_METHODS.has(packet.method)) {
    return {
      ok: false,
      status: 200,
      body: {
        jsonrpc: "2.0",
        id: packet.id ?? null,
        error: {
          code: -32601,
          message: `Method not found: ${packet.method}`,
        },
      },
    };
  }
  return { ok: true, packet };
}

export type ProtocolAuthContext = {
  token: string;
  clientId: string;
  scopes: string[];
  resource: string;
  userId?: string;
  connectionId?: string;
};

export type ProtocolHandlerFn = (
  request: Request,
  context: ProtocolAuthContext,
  validatedPacket: Record<string, any> | null,
) => Promise<Response>;

/**
 * Single-flight lazy initializer for the authenticated MCP protocol runtime.
 * Failed initialization promises are cleared so transient errors can recover.
 */
export function createLazyProtocolHandler(
  loader: () => Promise<ProtocolHandlerFn>,
): ProtocolHandlerFn & { isInitialized: () => boolean } {
  let instance: ProtocolHandlerFn | undefined;
  let pending: Promise<ProtocolHandlerFn> | undefined;

  const fn = async (
    request: Request,
    context: ProtocolAuthContext,
    validatedPacket: Record<string, any> | null,
  ): Promise<Response> => {
    if (!instance) {
      pending ??= loader()
        .then((resolved) => {
          instance = resolved;
          return resolved;
        })
        .finally(() => {
          pending = undefined;
        });
      instance = await pending;
    }
    return instance(request, context, validatedPacket);
  };

  return Object.assign(fn, {
    isInitialized: () => instance !== undefined,
  });
}
