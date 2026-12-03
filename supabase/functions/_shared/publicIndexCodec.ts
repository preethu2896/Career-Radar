import { compressDescription } from "./descriptionCodec.ts";
export const compressPublicIndex = compressDescription;
export async function expandPublicIndex(value: string) {
  if (!value.startsWith("CRGZ1:")) return value;
  const binary = atob(value.slice(6)),
    bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0)),
    reader = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"))
      .getReader(),
    decoder = new TextDecoder();
  let size = 0,
    out = "";
  try {
    while (true) {
      const r = await reader.read();
      if (r.done) break;
      size += r.value.byteLength;
      if (size > 16 * 1024 * 1024) throw Error("PUBLIC_INDEX_TOO_LARGE");
      out += decoder.decode(r.value, { stream: true });
    }
    return out + decoder.decode();
  } finally {
    await reader.cancel();
  }
}
