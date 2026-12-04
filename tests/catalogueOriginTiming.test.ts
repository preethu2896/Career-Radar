import { expect, it } from "vitest";
import { createServer } from "node:http";
import { timedCatalogueFetch } from "../server/catalogueOriginTiming.js";
it("measures actual header wait without retaining request content", async () => {
  const server = createServer((_req, res) =>
    setTimeout(() => res.end("public"), 35),
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address() as any;
    const { response, metrics } = await timedCatalogueFetch(
      fetch,
      new URL(
        `http://127.0.0.1:${address.port}/?private-test-value=never-record`,
      ),
      { headers: { "x-test-secret": "never-record" } },
    );
    expect(await response.text()).toBe("public");
    expect(metrics.origin_headers).toBeGreaterThanOrEqual(30);
    expect(metrics.origin_wait).toBeGreaterThanOrEqual(25);
    expect(
      Object.values(metrics).every(
        (v) => typeof v === "number" && Number.isFinite(v) && v >= 0,
      ),
    ).toBe(true);
    expect(JSON.stringify(metrics)).not.toMatch(
      /never-record|127\.0|private-test/,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
