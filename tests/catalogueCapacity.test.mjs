import { meteredCatalogueReader } from "../supabase/functions/_shared/catalogueHttpReader.ts";
import { jobTableScans } from "../supabase/functions/_shared/catalogueQueryPlans.ts";
import { it, expect, vi, afterEach } from "vitest";
import {
  planCrawl,
  updatesAllowed,
  usageAlerts,
} from "../supabase/functions/_shared/catalogueCrawlPlan.ts";
import { snapshotRead } from "../supabase/functions/_shared/catalogueSnapshot.ts";
import { createCatalogueProxy } from "../server/catalogueProxy.ts";
import { retentionPlan } from "../scripts/retain-catalogue-backups.mjs";
afterEach(() => vi.unstubAllEnvs());
it("rejects incomplete, empty, duplicate and over-half drops before closing anything", () => {
  const prior = Array.from({ length: 10 }, (_, i) => ({
    source_job_id: String(i),
    status: "OPEN",
    missing_checks: 0,
  }));
  for (const jobs of [
    [],
    [{ source_job_id: "1" }, { source_job_id: "1" }],
    prior.slice(0, 4),
  ])
    expect(() => planCrawl(prior, jobs)).toThrow();
  expect(() => planCrawl(prior, prior, false)).toThrow("CRAWL_FAILED");
  expect(planCrawl(prior, prior.slice(0, 5)).wouldClose).toBe(0);
  expect(
    planCrawl(
      prior.map((j) => ({ ...j, missing_checks: 1 })),
      prior.slice(0, 5),
    ).wouldClose,
  ).toBe(5);
});
it("defaults to disabled updates, honors the kill switch and warns at both exact thresholds", () => {
  const env = (values) => ({ get: (k) => values[k] });
  expect(updatesAllowed(env({}))).toBe(false);
  expect(updatesAllowed(env({ CATALOGUE_UPDATES_ENABLED: "true" }))).toBe(true);
  expect(
    updatesAllowed(
      env({
        CATALOGUE_UPDATES_ENABLED: "true",
        CATALOGUE_UPDATES_KILL_SWITCH: "true",
      }),
    ),
  ).toBe(false);
  expect(usageAlerts(249999999)).toHaveLength(0);
  expect(usageAlerts(250000000).map((a) => a.level)).toEqual([50]);
  expect(usageAlerts(400000000).map((a) => a.level)).toEqual([50, 80]);
});
const now = new Date("2026-12-03T06:00:00Z");
const snapshot = {
  version: 1,
  createdAt: now.toISOString(),
  companies: [
    {
      id: "c",
      name: "Company",
      profilePath: "/companies/c",
      country: "India",
      city: "Bengaluru",
    },
  ],
  jobs: [
    {
      id: "j",
      company_id: "c",
      company_name: "Company",
      title: "C++ Engineer",
      company_slug: "company",
      role_slug: "engineer",
      skills: ["C++"],
      location: "Bengaluru, India",
      work_mode: "Remote",
      status: "OPEN",
      source_enabled: 1,
      last_checked_at: now.toISOString(),
    },
  ],
};
it("uses the snapshot for filters and details but never revives stale or closed roles", async () => {
  expect(
    (
      await snapshotRead(
        snapshot,
        new URL("https://test/?action=jobs&query=c%2B%2B"),
        now,
      )
    ).rows,
  ).toHaveLength(1);
  expect(
    (
      await snapshotRead(
        snapshot,
        new URL("https://test/?action=jobs&location=Bangalore&workMode=Remote"),
        now,
      )
    ).rows,
  ).toHaveLength(1);
  expect(
    (
      await snapshotRead(
        snapshot,
        new URL("https://test/?action=job&id=j"),
        new Date(now.getTime() + 73 * 3600000),
      )
    ).job,
  ).toBeNull();
  expect(
    (
      await snapshotRead(
        {
          ...snapshot,
          jobs: snapshot.jobs.map((j) => ({ ...j, status: "CLOSED" })),
        },
        new URL("https://test/?action=jobs"),
        now,
      )
    ).rows,
  ).toEqual([]);
});
it.each([429, 503])(
  "serves a cold-process snapshot on %s with zero database reads and deduplicates repeat work",
  async (status) => {
    vi.stubEnv(
      "VITE_PUBLIC_CATALOGUE_URL",
      "https://test.supabase.co/functions/v1/catalogue",
    );
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify({ code: "CATALOGUE_READS_BLOCKED" }), {
          status,
          headers: { "x-catalogue-rows-read": "0" },
        }),
    );
    const fallback = vi.fn(async (url) =>
      snapshotRead(
        {
          ...snapshot,
          createdAt: new Date().toISOString(),
          jobs: snapshot.jobs.map((j) => ({
            ...j,
            last_checked_at: new Date().toISOString(),
          })),
        },
        url,
      ),
    );
    const handler = createCatalogueProxy({ fetcher, fallback, requireUsageEvidence: false });
    const response = () => ({
      statusCode: 200,
      headers: {},
      setHeader(k, v) {
        this.headers[k] = v;
      },
      end(v) {
        this.body = v;
      },
    });
    for (let i = 0; i < 2; i++) {
      const r = response();
      await handler({ method: "GET", url: "/api/catalogue?action=jobs" }, r);
      expect(r.statusCode).toBe(200);
      expect(JSON.parse(r.body).rows).toHaveLength(1);
      expect(r.headers["X-Catalogue-Rows-Read"]).toBe("0");
      expect(r.headers["Cache-Control"]).toBe("no-store");
      expect(r.headers["Vercel-CDN-Cache-Control"]).toBeUndefined();
    }
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fallback).toHaveBeenCalledTimes(1);
  },
);
it("retains the newest seven hot backups and ignores all other object paths", () => {
  const blobs = Array.from({ length: 10 }, (_, i) => ({
    pathname: `catalogue-hot-backups/run-${i}/catalogue.jsonl.gz`,
    uploadedAt: new Date(2026, 0, i + 1),
  }));
  const plan = retentionPlan([
    ...blobs,
    {
      pathname: "catalogue-backups/historical/catalogue.jsonl.gz",
      uploadedAt: new Date(),
    },
    {
      pathname: "catalogue-public-snapshots/latest.json.gz",
      uploadedAt: new Date(),
    },
  ]);
  expect(plan.keep).toHaveLength(7);
  expect(plan.remove.map((b) => b.pathname)).toEqual(
    blobs
      .slice(0, 3)
      .reverse()
      .map((b) => b.pathname),
  );
});

it("fails base job scans, including candidate aliases, without flagging a UNION result", () => {
  expect(
    jobTableScans("SELECT * FROM catalogue_jobs j", [
      { id: 2, parent: 0, detail: "SCAN j" },
    ]),
  ).toEqual(["SCAN j"]);
  expect(
    jobTableScans("SELECT * FROM catalogue_jobs candidate", [
      { id: 2, parent: 0, detail: "SCAN candidate USING INDEX old" },
    ]),
  ).toHaveLength(1);
  const rows = [
    { id: 2, parent: 0, detail: "CO-ROUTINE j" },
    { id: 4, parent: 2, detail: "SCAN j" },
    { id: 9, parent: 0, detail: "SCAN j" },
  ];
  expect(
    jobTableScans("SELECT * FROM (SELECT * FROM catalogue_jobs j) j", rows),
  ).toEqual(["SCAN j"]);
});

it("meters SDK-compatible SQL strings and objects, and rejects mutations before fetch", async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      results: [
        {
          type: "ok",
          response: {
            result: {
              cols: [{ name: "one" }],
              rows: [[{ type: "integer", value: "1" }]],
              rows_read: 0,
            },
          },
        },
      ],
    }),
  );
  const reader = meteredCatalogueReader(
    "http://localhost:1234",
    "local-test",
    fetcher,
  );
  expect((await reader.execute("SELECT 1 AS one")).rows).toEqual([{ one: 1 }]);
  expect((await reader.execute({ sql: "SELECT 1 AS one" })).rows).toEqual([
    { one: 1 },
  ]);
  expect(reader.rowsRead).toBe(0);
  expect(fetcher).toHaveBeenCalledTimes(2);
  await expect(
    reader.execute("UPDATE catalogue_jobs SET status='CLOSED'"),
  ).rejects.toThrow("READ_ONLY_TRANSPORT");
  expect(fetcher).toHaveBeenCalledTimes(2);
});
