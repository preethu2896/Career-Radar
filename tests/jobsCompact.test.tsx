import { it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { JobsPage } from "../src/ui/JobsPage.js";
import { SearchAutocomplete } from "../src/ui/SearchAutocomplete.js";
import {
  toggleJobsQuickFilter,
  reliableJobsTotal,
  usableJobsResponse,
} from "../src/services/jobsPageState.js";
import { EMPTY_JOB_FILTERS } from "../src/services/discovery.js";
import { key, tokens } from "../supabase/functions/_shared/publicHotModel.js";
const row = {
  id: "controlled",
  title: "Engineer",
  company_name: "Controlled employer",
};
it("toggles only supported filter contracts and preserves the rest", () => {
  const f = {
    ...EMPTY_JOB_FILTERS,
    query: "Bangalore",
    company: "Employer",
    location: "India",
    workMode: "Hybrid",
    posted: "7",
  };
  const r = toggleJobsQuickFilter(f, "remote");
  expect(r).toEqual({ ...f, workMode: "Remote" });
  expect(toggleJobsQuickFilter(r, "remote")).toEqual({ ...f, workMode: "" });
  const both = toggleJobsQuickFilter(r, "day");
  expect(both).toEqual({ ...f, workMode: "Remote", posted: "1" });
  expect(toggleJobsQuickFilter(both, "day").posted).toBe("");
});
it("rejects blocked success-shaped payloads and malformed rows", () => {
  for (const extra of [
    { code: "CATALOGUE_READS_BLOCKED" },
    { error: "unavailable" },
    { available: false },
    { success: false },
  ])
    expect(usableJobsResponse({ rows: [], total: 0, ...extra })).toBe(false);
  expect(usableJobsResponse({ rows: [{}], total: 1 })).toBe(false);
  expect(usableJobsResponse({ rows: [row], total: 1 })).toBe(true);
  expect(usableJobsResponse({ rows: [], total: 0 })).toBe(true);
});
it("displays only positive consistent counts", () => {
  const page = { rows: [row], postedCounts: {}, total: 1 };
  expect(reliableJobsTotal(page as any)).toBe(1);
  expect(reliableJobsTotal({ ...page, total: 0 } as any)).toBeNull();
  expect(reliableJobsTotal({ ...page, total: NaN } as any)).toBeNull();
  expect(reliableJobsTotal({ ...page, nextCursor: "next" } as any)).toBeNull();
  expect(
    reliableJobsTotal({ ...page, total: 26, nextCursor: "next" } as any),
  ).toBe(26);
  expect(
    reliableJobsTotal({ rows: [], total: 0, postedCounts: {} }),
  ).toBeNull();
  expect(
    reliableJobsTotal({ ...page, code: "CATALOGUE_READS_BLOCKED" } as any),
  ).toBeNull();
});
it("uses existing backend normalization for cities and skill punctuation", () => {
  expect(key("Bangalore")).toBe(key("Bengaluru"));
  expect(key("Gurgaon")).toBe(key("Gurugram"));
  expect(tokens("Bangalore C++ Python")).toEqual([
    "bengaluru",
    "cpp",
    "python",
  ]);
  expect(
    tokens("Software Engineer Controlled Employer Bengaluru Python"),
  ).toContain("bengaluru");
});
it("renders one compact search control and no introductory Stack or location field", () => {
  vi.stubGlobal("window", { location: { search: "" } });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const html = renderToStaticMarkup(<JobsPage />);
  const form = html.slice(html.indexOf("<form"), html.indexOf("</form>"));
  expect(form.match(/<input/g)).toHaveLength(1);
  expect(form.match(/<button/g)).toHaveLength(1);
  expect(form).toContain('placeholder="Role, company or city"');
  expect(form).toContain('aria-label="Search jobs"');
  expect(html).not.toMatch(/mStack\.webp|id="jobs-location"/);
  expect(html).toContain("Last 24h");
  expect(html).toContain('aria-pressed="false"');
  expect(html).toContain("<span>Your next move</span> <em>is on the radar.</em>");
  vi.unstubAllGlobals();
});
it("keeps the shared autocomplete submit presentation unchanged by default", () => {
  const props = {
    value: "",
    onChange: () => {},
    choices: [],
    label: "Search",
    onSearch: () => {},
  };
  const normal = renderToStaticMarkup(<SearchAutocomplete {...props} />);
  const compact = renderToStaticMarkup(
    <SearchAutocomplete {...props} showSubmitButton={false} />,
  );
  expect(normal).toContain("cr-search-submit");
  expect(compact).not.toContain("cr-search-submit");
  expect(compact).toContain('role="combobox"');
});
