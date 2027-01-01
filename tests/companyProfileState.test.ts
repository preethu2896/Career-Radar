import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  company: vi.fn(),
  request: vi.fn(),
  detail: vi.fn(),
}));
vi.mock("../src/services/publicCatalogueClient.js", () => ({
  catalogueCompany: mock.company,
  catalogueRequest: mock.request,
}));
vi.mock("../src/services/candidateWorkspace.js", () => ({
  loadOpportunity: mock.detail,
}));
import {
  DEFAULT_PROFILE_FILTERS,
  ProfilePageCache,
  loadProfileCompany,
  loadProfileJobs,
  loadProfileOverview,
  profileCount,
  profilePageTotal,
  profileLocation,
  readProfileLocation,
  usableProfileCompany,
  usableProfileJobs,
} from "../src/services/companyProfileState.js";
const c = { id: "company", name: "Company", description: null } as any;
const row = {
  id: "role",
  title: "Role",
  company_name: "Company",
  description: null,
} as any;
beforeEach(() => vi.clearAllMocks());
it("passes cancellation and explicit retry through company and jobs loading", async () => {
  const signal = new AbortController().signal;
  mock.company.mockResolvedValue({ company: c });
  mock.request.mockResolvedValue({ rows: [row], nextCursor: "next" });
  await loadProfileCompany("/companies/company", signal, true);
  await loadProfileJobs(
    "company",
    DEFAULT_PROFILE_FILTERS,
    "known",
    signal,
    true,
  );
  expect(mock.company).toHaveBeenCalledWith("/companies/company", signal, true);
  expect(mock.request).toHaveBeenCalledWith(
    "jobs",
    {
      companyId: "company",
      ...DEFAULT_PROFILE_FILTERS,
      limit: 15,
      cursor: "known",
    },
    signal,
    true,
  );
});
it.each([
  { code: "CATALOGUE_READS_BLOCKED", company: null },
  { company: {} },
  { error: "offline", company: c },
  { rows: [] },
])("rejects non-usable company envelopes %j", async (v) => {
  expect(usableProfileCompany(v)).toBe(false);
  mock.company.mockResolvedValue(v);
  await expect(
    loadProfileCompany("/companies/company", new AbortController().signal),
  ).rejects.toThrow("could not be loaded");
});
it.each([
  { rows: [], total: 0, code: "CATALOGUE_READS_BLOCKED" },
  { rows: [] },
  { rows: null },
  { rows: [{}] },
  { rows: [], total: 0, nextCursor: "next" },
])("rejects failure/ambiguous empty job envelopes %j", async (v) => {
  expect(usableProfileJobs(v)).toBe(false);
  mock.request.mockResolvedValue(v);
  await expect(
    loadProfileJobs(
      "company",
      DEFAULT_PROFILE_FILTERS,
      null,
      new AbortController().signal,
    ),
  ).rejects.toThrow("could not be loaded");
});
it("distinguishes confirmed zero from unavailable counts", () => {
  expect(usableProfileCompany({ company: null })).toBe(true);
  expect(usableProfileJobs({ rows: [], total: 0, nextCursor: null })).toBe(
    true,
  );
  expect(usableProfileJobs({ rows: [row] })).toBe(true);
  expect(profileCount(undefined)).toBe(null);
  expect(profileCount(-1)).toBe(null);
  expect(profileCount(0)).toBe(0);
});
it("loads source overview only when absent and propagates cancellation", async () => {
  const signal = new AbortController().signal;
  expect(
    await loadProfileOverview(
      { ...c, description: "Source text" },
      [row],
      signal,
    ),
  ).toBe("Source text");
  expect(mock.detail).not.toHaveBeenCalled();
  mock.detail.mockResolvedValue({
    description:
      "About the company\nCompany supplies source information.\nResponsibilities\nDeliver work.",
  });
  await loadProfileOverview(c, [row], signal);
  expect(mock.detail).toHaveBeenCalledWith("role", signal, false);
});
it("rejects cancellation rather than turning it into empty jobs", async () => {
  const controller = new AbortController();
  controller.abort();
  mock.request.mockRejectedValue(new DOMException("Aborted", "AbortError"));
  await expect(
    loadProfileJobs(
      "company",
      DEFAULT_PROFILE_FILTERS,
      null,
      controller.signal,
    ),
  ).rejects.toThrow("Aborted");
});
it("keeps only reachable pages with bounded, expiring query-specific state", () => {
  const cache = new ProfilePageCache();
  cache.put("one", 1, { rows: [row], nextCursor: "valid" });
  expect(cache.cursor("one", 2)).toBe("valid");
  expect(cache.cursor("one", 4)).toBeUndefined();
  expect(cache.get("one", 1)?.rows[0]?.title).toBe("Role");
  expect(cache.cursor("other", 2)).toBeUndefined();
  cache.clear("one");
  expect(cache.reachable("one")).toEqual([1]);
  for (let i = 0; i < 5; i++)
    cache.put(String(i), 1, { rows: [row], nextCursor: "next" });
  expect(cache.cursor("0", 2)).toBeUndefined();
});
it("round trips only supported filters and truthful page state", () => {
  const state = readProfileLocation(
    "?query=Engineer&workMode=Remote&sort=checked&page=3",
  );
  expect(profileLocation("/companies/company", state.filters, state.page)).toBe(
    "/companies/company?query=Engineer&workMode=Remote&sort=checked&page=3",
  );
  expect(readProfileLocation("?page=-1&workMode=fake&sort=salary")).toEqual({
    filters: DEFAULT_PROFILE_FILTERS,
    page: 1,
  });
});
it("rejects malformed optional fields rather than crashing the profile renderer", () => {
  expect(usableProfileCompany({ company: { ...c, description: 42 } })).toBe(
    false,
  );
  expect(
    usableProfileCompany({ company: { ...c, cityAssociations: {} } }),
  ).toBe(false);
  expect(usableProfileJobs({ rows: [{ ...row, salary: { value: 1 } }] })).toBe(
    false,
  );
});

it("does not present inconsistent or guarded-query counts as catalogue totals", () => {
  expect(profilePageTotal({ rows: [row], total: 0 }, 1)).toBe(null);
  expect(
    profilePageTotal(
      { rows: [], total: 0, searchNotice: "Type at least 2 characters" },
      1,
    ),
  ).toBe(null);
  expect(profilePageTotal({ rows: [], total: 0 }, 1)).toBe(0);
  expect(profilePageTotal({ rows: [row], total: 16 }, 2)).toBe(16);
});
