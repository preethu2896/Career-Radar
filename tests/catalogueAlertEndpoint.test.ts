import { it, expect, vi, afterEach } from "vitest";
import { createCatalogueAlertEndpoint } from "../server/catalogueAlertEndpoint.js";
afterEach(() => vi.unstubAllEnvs());
it("claims 50/80/95 only once per month, test sends without claims, and rejects unauthorized summaries", async () => {
  vi.stubEnv("CATALOGUE_ALERT_SECRET", "unit-secret");
  const receipts = new Set<string>(),
    claim = vi.fn(async (m: string, l: number) => {
      const k = m + ":" + l;
      if (receipts.has(k)) return false;
      receipts.add(k);
      return true;
    }),
    send = vi.fn(async () => "telegram"),
    handler = createCatalogueAlertEndpoint({ claim, send });
  const summary = {
    month: "2026-12",
    rowsRead: 475000000,
    cap: 500000000,
    percentage: 95,
    topEndpoints: [{ endpoint: "jobs", rowsRead: 475000000 }],
  };
  const call = async (body: any, auth = "unit-secret") => {
    const res: any = { statusCode: 200, setHeader: vi.fn(), end: vi.fn() };
    await handler(
      {
        method: "POST",
        headers: { authorization: "Bearer " + auth },
        body,
      } as any,
      res,
    );
    return res;
  };
  expect((await call({ summary }, "wrong")).statusCode).toBe(401);
  expect(send).not.toHaveBeenCalled();
  await call({ summary });
  expect(send).toHaveBeenCalledTimes(3);
  await call({ summary });
  expect(send).toHaveBeenCalledTimes(3);
  await call({ summary, test: true });
  expect(send).toHaveBeenCalledTimes(4);
  expect(claim).toHaveBeenCalledTimes(6);
  await call({ summary: { ...summary, month: "2027-01" } });
  expect(send).toHaveBeenCalledTimes(7);
  expect((await call({ summary: { ...summary, cap: 1 } })).statusCode).toBe(
    400,
  );
});
it("keeps a failed delivery claimed for manual review rather than sending duplicates", async () => {
  vi.stubEnv("CATALOGUE_ALERT_SECRET", "unit-secret");
  let claimed = false;
  const send = vi.fn(async () => {
      throw Error("private transport failure");
    }),
    handler = createCatalogueAlertEndpoint({
      claim: async () => {
        if (claimed) return false;
        claimed = true;
        return true;
      },
      send,
    });
  const req: any = {
      method: "POST",
      headers: { authorization: "Bearer unit-secret" },
      body: {
        summary: {
          month: "2026-12",
          rowsRead: 250000000,
          cap: 500000000,
          percentage: 50,
          topEndpoints: [],
        },
      },
    },
    res: any = { statusCode: 200, setHeader: vi.fn(), end: vi.fn() };
  await handler(req, res);
  expect(res.statusCode).toBe(503);
  await handler(req, res);
  expect(send).toHaveBeenCalledTimes(1);
  expect(res.end.mock.calls.flat().join()).not.toContain(
    "private transport failure",
  );
});
