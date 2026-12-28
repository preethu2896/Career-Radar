/**
 * Zero-dependency streaming request body limiter & safe JSON parser (Phase R5A).
 *
 * - MCP maximum body size: 64 KiB (65,536 bytes).
 * - OAuth maximum body size: 16 KiB (16,384 bytes).
 * - Rejects oversized Content-Length early, AND cancels oversized streams
 *   mid-read (never trusts Content-Length alone).
 * - Rejects invalid UTF-8, malformed JSON, prototype pollution keys, and
 *   excessive nesting depth.
 */

export const MCP_MAX_BODY_BYTES = 64 * 1024;
export const OAUTH_MAX_BODY_BYTES = 16 * 1024;
export const MAX_JSON_DEPTH = 24;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export class BodyLimitError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "BodyLimitError";
    this.code = code;
    this.status = status;
  }
}

export async function readBoundedBody(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array> {
  const contentLengthRaw = request.headers.get("content-length");
  if (contentLengthRaw !== null) {
    const declared = Number(contentLengthRaw);
    if (!Number.isFinite(declared) || declared < 0 || !Number.isInteger(declared)) {
      throw new BodyLimitError("invalid_request", "Invalid Content-Length header", 400);
    }
    if (declared > maxBytes) {
      await request.body?.cancel("CONTENT_LENGTH_EXCEEDED").catch(() => {});
      throw new BodyLimitError(
        "payload_too_large",
        `Request body exceeds ${maxBytes} byte limit`,
        413,
      );
    }
  }

  if (!request.body) {
    return new Uint8Array(0);
  }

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
        throw new BodyLimitError(
          "payload_too_large",
          `Request body exceeds ${maxBytes} byte limit`,
          413,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

export async function readBoundedUtf8(
  request: Request,
  maxBytes: number,
): Promise<string> {
  const bytes = await readBoundedBody(request, maxBytes);
  try {
    return utf8Decoder.decode(bytes);
  } catch {
    throw new BodyLimitError("invalid_request", "Invalid UTF-8 request body", 400);
  }
}

export function assertSafeJsonValue(value: unknown, depth = 0): void {
  if (depth > MAX_JSON_DEPTH) {
    throw new BodyLimitError(
      "invalid_request",
      `JSON nesting depth exceeds ${MAX_JSON_DEPTH}`,
      400,
    );
  }
  if (value === null || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) assertSafeJsonValue(item, depth + 1);
    return;
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new BodyLimitError(
        "invalid_request",
        `Disallowed object key: ${key}`,
        400,
      );
    }
    assertSafeJsonValue((value as Record<string, unknown>)[key], depth + 1);
  }
}

export async function parseBoundedJson(
  request: Request,
  maxBytes: number,
): Promise<unknown> {
  const text = await readBoundedUtf8(request, maxBytes);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BodyLimitError("invalid_request", "Malformed JSON body", 400);
  }
  assertSafeJsonValue(parsed, 0);
  return parsed;
}
