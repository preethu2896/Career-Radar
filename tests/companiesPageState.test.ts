import { describe, it, expect } from "vitest";
import {
  CompaniesPageCache,
  companiesLocation,
  companiesQueryKey,
  readCompaniesLocation,
  usableCompanyPage,
  companyRoleCount,
  reliableCompanyTotal,
  companyProfileDestination,
  directoryLocation,
  EMPTY_COMPANY_FILTERS,
  type CompanyPage,
  type DirectoryCompany,
} from "../src/services/companiesPageState.js";
const row = {
  id: "c",
  name: "Company",
  cityAssociations: [],
  city: "Bengaluru",
  country: "India",
} as unknown as DirectoryCompany;
const page = (next: string | null = null): CompanyPage => ({
  rows: [row],
  total: 30,
  nextCursor: next,
});
describe("Companies response integrity", () => {
  it.each([
    null,
    { rows: [], code: "RATE_LIMITED", total: 0 },
    { rows: [], total: -1 },
    { rows: [] },
    {},
    { rows: [], code: "CATALOGUE_READS_BLOCKED" },
    { rows: [], available: false },
    { rows: [], error: "blocked" },
    { rows: [{}] },
    { rows: [], total: 3 },
    { rows: [], nextCursor: "c" },
  ])("rejects unreliable payload %#", (v) =>
    expect(usableCompanyPage(v)).toBe(false),
  );
  it("accepts a confirmed empty response and optional totals", () => {
    expect(usableCompanyPage({ rows: [], total: 0 })).toBe(true);
    expect(usableCompanyPage({ rows: [row] })).toBe(true);
  });
  it("omits missing and inconsistent totals without inventing zero", () => {
    expect(reliableCompanyTotal(null, 1)).toBeNull();
    expect(reliableCompanyTotal({ rows: [row] }, 1)).toBeNull();
    expect(reliableCompanyTotal({ ...page("n"), total: 1 }, 1)).toBeNull();
    expect(reliableCompanyTotal(page("n"), 1)).toBe(30);
  });
  it.each([undefined, null, -1, 1.5, NaN, "4"])(
    "omits unavailable or invalid vacancy count %#",
    (n) => expect(companyRoleCount(n)).toBeNull(),
  );
  it("preserves genuine zero and positive supplied counts", () => {
    expect(companyRoleCount(0)).toBe(0);
    expect(companyRoleCount(7)).toBe(7);
  });
  it("only creates internal profile destinations", () => {
    expect(
      companyProfileDestination({
        ...row,
        profilePath: "https://private.invalid/careers",
      }),
    ).toBe("/companies/c");
    expect(
      companyProfileDestination({
        ...row,
        profilePath: "/jobs/india/bengaluru/company",
      }),
    ).toBe("/jobs/india/bengaluru/company");
  });
  it("omits unknown locations and respects source order", () => {
    expect(
      directoryLocation({ ...row, city: "Unknown", country: "Unspecified" }),
    ).toBe("");
    expect(directoryLocation(row)).toBe("Bengaluru, India");
  });
});
describe("query-specific reachable pages", () => {
  it("serializes filters/page and restores safe defaults", () => {
    const f = {
      ...EMPTY_COMPANY_FILTERS,
      query: "Design",
      city: "Bangalore",
      added: "1",
      sort: "name",
    };
    expect(
      readCompaniesLocation(companiesLocation(f, 3).split("?")[1]!),
    ).toEqual({ filters: f, page: 3 });
    expect(readCompaniesLocation("?sort=bad&page=NaN").page).toBe(1);
  });
  it("normalizes equivalent query cache keys", () =>
    expect(
      companiesQueryKey({ ...EMPTY_COMPANY_FILTERS, query: "  BANGALORE " }),
    ).toBe(
      companiesQueryKey({ ...EMPTY_COMPANY_FILTERS, query: "bengaluru" }),
    ));
  it("only records returned next cursors, never distant pages", () => {
    const c = new CompaniesPageCache();
    expect(c.cursor("q", 9)).toBeUndefined();
    c.put("q", 1, page("two"));
    expect(c.reachable("q")).toEqual([1, 2]);
    expect(c.cursor("q", 2)).toBe("two");
  });
  it("restores cached responses without truncating the visited chain", () => {
    const c = new CompaniesPageCache();
    c.put("q", 1, page("two"));
    c.put("q", 2, page("three"));
    expect(c.get("q", 1)).toEqual(page("two"));
    expect(c.reachable("q")).toEqual([1, 2, 3]);
  });
  it("invalidates later cursors on revalidated earlier pages", () => {
    const c = new CompaniesPageCache();
    c.put("q", 1, page("two"));
    c.put("q", 2, page("three"));
    c.put("q", 1, page());
    expect(c.reachable("q")).toEqual([1]);
    expect(c.get("q", 2)).toBeNull();
  });
  it("expires cached data, query chains and validUntil", () => {
    const c = new CompaniesPageCache();
    c.put("q", 1, page("two"), 0);
    expect(c.get("q", 1, 30001)).toBeNull();
    expect(c.entry("q", 300001).cursors.size).toBe(1);
    c.put("v", 1, { ...page(), validUntil: "2000-01-01" });
    expect(c.get("v", 1)).toBeNull();
  });
  it("bounds query chains and ignores invalid pages", () => {
    const c = new CompaniesPageCache();
    for (let n = 0; n < 5; n++) c.put("q" + n, 1, page("two"));
    expect(c.cursor("q0", 2)).toBeUndefined();
    c.put("x", 21, page("n"));
    expect(c.cursor("x", 22)).toBeUndefined();
  });
});

it("does not conflate exact industry filters across fallback contracts", () =>
  expect(
    companiesQueryKey({ ...EMPTY_COMPANY_FILTERS, industry: "Software" }),
  ).not.toBe(
    companiesQueryKey({ ...EMPTY_COMPANY_FILTERS, industry: "software" }),
  ));
