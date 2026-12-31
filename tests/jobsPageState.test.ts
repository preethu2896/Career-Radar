import { expect, it } from "vitest";
import {
  JobsPageCache,
  jobsQueryKey,
  jobsLocation,
  readJobsLocation,
  pageWindow,
} from "../src/services/jobsPageState.js";
import { EMPTY_JOB_FILTERS } from "../src/services/discovery.js";
const value = {
  rows: [],
  total: 0,
  postedCounts: {},
  nextCursor: "provided-next-cursor",
};
it("uses canonical validated filters and bounded page values", () => {
  expect(
    readJobsLocation(
      "?workMode=bad&sort=bad&posted=99&experience=senior&page=999",
    ).filters,
  ).toEqual(EMPTY_JOB_FILTERS);
  expect(readJobsLocation("?page=4").page).toBe(4);
});
it("round trips URL filters and page without offsets", () => {
  const f = {
    ...EMPTY_JOB_FILTERS,
    query: "Design & Research",
    workMode: "Remote",
  };
  expect(readJobsLocation(jobsLocation(f, 3).split("?")[1]!)).toEqual({
    filters: f,
    page: 3,
  });
  expect(jobsLocation(f, 3)).not.toContain("offset");
});
it("normalizes query cache identity", () => {
  expect(jobsQueryKey({ ...EMPTY_JOB_FILTERS, query: " DESIGN " })).toEqual(
    jobsQueryKey({ ...EMPTY_JOB_FILTERS, query: "design" }),
  );
});
it("exposes only supplied reachable cursors and no invented total pages", () => {
  const c = new JobsPageCache();
  expect(c.reachable("a")).toEqual([1]);
  expect(c.cursor("a", 9)).toBeUndefined();
  c.put("a", 1, value);
  expect(c.reachable("a")).toEqual([1, 2]);
  expect(c.cursor("a", 2)).toBe(value.nextCursor);
});
it("caches exact pages separately without accumulating rows", () => {
  const c = new JobsPageCache();
  c.put("a", 1, value);
  c.put("a", 2, { ...value, nextCursor: null });
  expect(c.get("a", 1)).toEqual(value);
  expect(c.get("a", 2)?.nextCursor).toBeNull();
  expect(c.reachable("a")).toEqual([1, 2]);
});
it("expires page responses after 30 seconds", () => {
  const c = new JobsPageCache();
  c.put("a", 1, value, 1000);
  expect(c.get("a", 1, 30999)).toEqual(value);
  expect(c.get("a", 1, 31000)).toBeNull();
});
it("expires cursor chains and recovers explicitly", () => {
  const c = new JobsPageCache();
  c.put("a", 1, value, 1000);
  expect(c.entry("a", 301001).cursors.has(2)).toBe(false);
  c.put("b", 1, value);
  c.clear("b");
  expect(c.cursor("b", 2)).toBeUndefined();
});
it("bounds query chains to four and prevents cross-query cursors", () => {
  const c = new JobsPageCache();
  for (let i = 0; i < 5; i++) c.put(String(i), 1, value);
  expect(c.cursor("0", 2)).toBeUndefined();
  expect(c.cursor("4", 2)).toBe(value.nextCursor);
  expect(c.cursor("other", 2)).toBeUndefined();
});
it("invalidates later cursors when a page generation changes", () => {
  const c = new JobsPageCache();
  c.put("a", 1, value);
  c.put("a", 2, value);
  c.put("a", 1, { ...value, nextCursor: null });
  expect(c.reachable("a")).toEqual([1]);
  expect(c.get("a", 2)).toBeNull();
});
it("uses ellipsis without inventing unvisited pages", () => {
  expect(pageWindow([1, 2, 3, 4, 5, 6, 7], 6, true)).toEqual([1, "…", 6, 7]);
  expect(pageWindow([1, 2, 3], 1, false)).toEqual([1, 2, 3]);
});

it("synchronizes supported same-route Jobs link destinations", async () => {
  const { jobsLinkLocation } = await import("../src/services/jobsPageState.js");
  expect(jobsLinkLocation("/jobs", "https://example.test")).toEqual({
    filters: EMPTY_JOB_FILTERS,
    page: 1,
  });
  expect(
    jobsLinkLocation("/jobs?query=design&page=2", "https://example.test"),
  ).toEqual({ filters: { ...EMPTY_JOB_FILTERS, query: "design" }, page: 2 });
});
it("does not adopt unrelated, hash or external navigation", async () => {
  const { jobsLinkLocation } = await import("../src/services/jobsPageState.js");
  for (const href of [
    "/companies",
    "/pricing",
    "/jobs/company/role",
    "/jobs#details",
    "https://other.test/jobs",
  ])
    expect(jobsLinkLocation(href, "https://example.test")).toBeNull();
});
