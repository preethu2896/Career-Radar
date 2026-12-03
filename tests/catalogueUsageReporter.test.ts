import { it, expect, vi } from "vitest";
import { reportOriginUsage } from "../supabase/functions/_shared/catalogueUsageReporter.js";
it("retries the identical event id without including credentials in the body", async () => {
  const fetcher: any = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true }),
    env = {
      get: (k: string) =>
        k === "CATALOGUE_ALERT_ENDPOINT"
          ? "https://career.example/api/catalogue-alerts"
          : k === "CATALOGUE_ALERT_SECRET"
            ? "unit-private-test"
            : undefined,
    },
    event = {
      requestId: "origin-private-test",
      at: new Date().toISOString(),
      action: "jobs",
      rowsRead: 5,
    };
  expect(await reportOriginUsage(event, env, fetcher)).toBe(true);
  expect(fetcher.mock.calls[0][1].body).toBe(fetcher.mock.calls[1][1].body);
  expect(fetcher.mock.calls[0][1].body).not.toContain("unit-private-test");
});
