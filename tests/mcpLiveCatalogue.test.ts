import { expect, it, vi } from "vitest";
import {
  remoteCatalogue,
  productionCatalogue,
} from "../server/assistantCatalogue.js";
import { createRemoteMcp } from "../src/mcp/remote.js";

function fixture() {
  let now = Date.parse("2026-11-29T10:00:00Z");
  const execute = vi.fn(async (s: any): Promise<{ rows: any[] }> => ({
    rows: s.sql.includes("catalogue_meta")
      ? [{ value: "ready" }]
      : s.sql.includes("catalogue_companies WHERE")
        ? [{ id: "one", name: "Company", country: "India" }]
        : [],
  }));
  const catalogue = remoteCatalogue({ execute }, () => now);
  return { catalogue, execute, advance: (ms: number) => (now += ms) };
}
it("makes no database calls on construction/status, reports unprobed readiness honestly", () => {
  const { catalogue, execute } = fixture();
  expect(catalogue.status()).toMatchObject({
    catalogueAvailable: false,
    catalogueState: "AWAITING_FIRST_QUERY",
  });
  expect(execute).not.toHaveBeenCalled();
});
it("coalesces import readiness and normalized searches; never performs total counts", async () => {
  const { catalogue, execute } = fixture();
  await Promise.all([
    catalogue.search({ query: "React" }),
    catalogue.search({ query: "react" }),
  ]);
  expect(execute).toHaveBeenCalledTimes(2);
  expect(catalogue.status()).toMatchObject({ catalogueAvailable: true });
  await catalogue.search({ query: "React" });
  expect(execute).toHaveBeenCalledTimes(2);
  expect(
    execute.mock.calls.every(([s]) => !s.sql.match(/count\(|OFFSET/i)),
  ).toBe(true);
});
it("fails closed for unfinished imports and waits five minutes before another probe", async () => {
  const { catalogue, execute, advance } = fixture();
  execute.mockResolvedValueOnce({ rows: [{ value: "importing" }] });
  await expect(catalogue.search({ query: "React" })).rejects.toMatchObject({
    code: "CATALOGUE_UNAVAILABLE",
  });
  await expect(catalogue.company("one")).rejects.toMatchObject({
    code: "CATALOGUE_UNAVAILABLE",
  });
  expect(execute).toHaveBeenCalledTimes(1);
  advance(300001);
  await catalogue.company("one");
  expect(execute).toHaveBeenCalledTimes(3);
});
it("hides upstream secrets and stops even cached results during a database failure", async () => {
  const { catalogue, execute, advance } = fixture();
  await catalogue.search({ query: "React" });
  execute.mockRejectedValueOnce(Error("secret token and quota details"));
  await expect(catalogue.company("one")).rejects.toThrow(
    "Live catalogue is unavailable",
  );
  expect(catalogue.status()).toMatchObject({
    catalogueAvailable: false,
    catalogueState: "TEMPORARILY_UNAVAILABLE",
  });
  await expect(catalogue.search({ query: "React" })).rejects.toMatchObject({
    code: "CATALOGUE_UNAVAILABLE",
  });
  expect(execute).toHaveBeenCalledTimes(3);
  advance(300001);
  await catalogue.search({ query: "React" });
  expect(execute).toHaveBeenCalledTimes(5);
});
it("keeps paused/missing/invalid configurations disabled without network access or fallback", async () => {
  for (const env of [
    {},
    {
      CAREERRADAR_MCP_CATALOGUE_ENABLED: "false",
      TURSO_DATABASE_URL: "libsql://fixture.turso.io",
      TURSO_AUTH_TOKEN: "secret",
    },
    {
      CAREERRADAR_MCP_CATALOGUE_ENABLED: "true",
      TURSO_DATABASE_URL: "file:/backup.sqlite",
      TURSO_AUTH_TOKEN: "secret",
    },
    {
      CAREERRADAR_MCP_CATALOGUE_ENABLED: "true",
      TURSO_DATABASE_URL: "libsql://fixture.turso.io@evil.invalid",
      TURSO_AUTH_TOKEN: "secret",
    },
  ]) {
    const service = productionCatalogue(env);
    expect(service.status()).toMatchObject({
      catalogueState: "DISABLED",
      catalogueAvailable: false,
    });
    await expect(service.search({ query: "React" })).rejects.toMatchObject({
      code: "CATALOGUE_UNAVAILABLE",
    });
  }
});
it("rechecks cached import readiness after a minute", async () => {
  const { catalogue, execute, advance } = fixture();
  await catalogue.company("one");
  advance(60001);
  expect(catalogue.status()).toMatchObject({
    catalogueAvailable: false,
    catalogueState: "AWAITING_FIRST_QUERY",
  });
  await catalogue.company("one");
  expect(execute).toHaveBeenCalledTimes(4);
});
it("requires OAuth before calling the injected catalogue and routes authenticated MCP searches", async () => {
  const { catalogue, execute } = fixture();
  let valid = true;
  const handler = createRemoteMcp({
    origin: "https://career.example",
    enabled: true,
    catalogue,
    store: {
      call: async () =>
        valid
          ? { client_id: "client", user_id: "user", connection_id: "grant" }
          : { error: "invalid_token" },
    },
  });
  const invoke = (token?: string) =>
    handler(
      new Request("https://career.example/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(token ? { authorization: "Bearer " + token } : {}),
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "careerradar_search_jobs",
            arguments: { query: "React" },
          },
        }),
      }),
    );
  expect((await invoke()).status).toBe(401);
  expect(execute).not.toHaveBeenCalled();
  const result = await invoke("a".repeat(64));
  expect(result.status).toBe(200);
  expect(await result.text()).toContain("No matches for these search terms.");
  valid = false;
  expect((await invoke("a".repeat(64))).status).toBe(401);
  expect(execute).toHaveBeenCalledTimes(2);
});

it("limits uncached tool reads per instance without allowing a retry loop", async () => {
  const { catalogue, execute } = fixture();
  for (let i = 0; i < 40; i++) await catalogue.company("company-" + i);
  await expect(catalogue.company("another")).rejects.toMatchObject({
    code: "READ_BUDGET_EXHAUSTED",
  });
  expect(execute).toHaveBeenCalledTimes(41); // one readiness check, forty point reads
  await catalogue.company("company-0"); // public cache remains usable within its freshness window
  expect(execute).toHaveBeenCalledTimes(41);
});
it("bounds concurrent database queries without failing unrelated in-flight reads", async () => {
  const { catalogue, execute } = fixture();
  await catalogue.search({ query: "React" });
  const release: Array<() => void> = [];
  execute.mockImplementation(
    () =>
      new Promise((resolve) =>
        release.push(() => resolve({ rows: [{ id: "one", name: "Company" }] })),
      ),
  );
  const a = catalogue.company("a"),
    b = catalogue.company("b");
  await expect(catalogue.company("c")).rejects.toMatchObject({ code: "BUSY" });
  release.forEach((fn) => fn());
  await Promise.all([a, b]);
  expect(catalogue.status()).toMatchObject({ catalogueAvailable: true });
});

it("keeps remote application and career links locked after account connection", async () => {
  const { catalogue, execute } = fixture();
  execute.mockImplementation(async (s) => ({
    rows: s.sql.includes("catalogue_meta")
      ? [{ value: "ready" }]
      : [
          {
            id: "one",
            name: "Company",
            title: "Role",
            description:
              "Apply https://private.example or mail private@example.invalid",
            application_url: "https://private.example",
            status: "OPEN",
            source_enabled: 1,
            last_checked_at: "2026-11-29T09:00:00Z",
          },
        ],
  }));
  const job = await catalogue.job("one"),
    company = await catalogue.company("one");
  expect(job).toMatchObject({
    applicationAccess: "LOCKED_USE_CAREERRADAR_ACCESS_FLOW",
  });
  expect(company).toMatchObject({
    careersAccess: "LOCKED_USE_CAREERRADAR_ACCESS_FLOW",
    contacts: "PRIVATE",
  });
  expect(JSON.stringify([job, company])).not.toMatch(
    /https:|private@|application_url/,
  );
});
