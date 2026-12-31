import { expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { JobDetails, RelatedJobCard } from "../src/ui/JobDetails.js";
import { applicationPresentation } from "../src/ui/JobApplication.js";
import { ProductNavigation } from "../src/ui/SiteHeader.js";
import type { Opportunity } from "../src/services/candidateWorkspace.js";
import type { SiteAccount } from "../src/ui/SiteHeader.js";
const account = {
  userId: null,
  loading: false,
  error: "",
  snapshot: null,
  retry: () => {},
} as SiteAccount;
const job = {
  id: "controlled",
  company_slug: "controlled",
  role_slug: "role",
  company_name: "Controlled employer",
  title: "Controlled role",
  location: "Bengaluru",
  work_mode: "Hybrid",
  employment_type: "Full-time",
  salary: null,
  published_at: "2026-12-28T12:00:00Z",
  last_checked_at: "2026-12-31T12:00:00Z",
  skills: [],
  description:
    "Responsibilities\nOriginal role words.\nAbout the company\nOriginal company words.",
  source_kind: "OFFICIAL",
  status: "OPEN",
  has_verified_source: true,
  feed_board_id: "controlled-source",
  application_url: null,
  source_url: "",
  experience_requirement: null,
  education_requirement: null,
  graduation_requirement: null,
  marks_requirement: null,
  application_instructions: null,
  contact_email: null,
  contact_source_url: null,
  first_seen_at: "2026-12-28T12:00:00Z",
} as Opportunity;
it("places the genuine date in the metadata row and retains separated source company words", () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-31T12:00:00Z"));
  const html = renderToStaticMarkup(
    <JobDetails job={job} account={account} navigate={() => {}} />,
  );
  expect(html).toMatch(
    /jd-role-meta[\s\S]*Hybrid[\s\S]*Posted 3 days ago[\s\S]*<\/header>/,
  );
  expect(html).toContain("Original role words.");
  expect(html).toContain("Original company words.");
  expect(html).not.toMatch(
    /Last checked|checked on|Structural preview|state selector|source paragraph|<canvas/,
  );
  vi.restoreAllMocks();
});
it("omits missing optional data and never substitutes checked time on related cards", () => {
  const missing = {
    ...job,
    published_at: null,
    location: null,
    work_mode: null,
    employment_type: null,
    description: null,
    skills: [],
  };
  const html = renderToStaticMarkup(
    <JobDetails job={missing} account={account} navigate={() => {}} />,
  );
  expect(html).not.toMatch(
    /jd-role-meta|Posted|Checked|Salary|Unknown location/,
  );
  const related = renderToStaticMarkup(<RelatedJobCard job={missing} />);
  expect(related).not.toMatch(/Posted|Checked|Location not stated|href="http/);
  expect(related.match(/<a /g)).toHaveLength(1);
  expect(related).toContain("View role: Controlled role");
});
it("uses only actual product routes and keeps pricing inside account options", () => {
  const guest = renderToStaticMarkup(
    <ProductNavigation
      path="/jobs/controlled/role"
      account={account}
      onSignOut={() => {}}
    />,
  );
  const nav = guest.slice(guest.indexOf("<nav"), guest.indexOf("</nav>"));
  expect(nav).toContain('href="/jobs"');
  expect(nav).toContain('href="/companies"');
  expect(nav).not.toMatch(/Pricing|Menu|Refer/);
  expect(guest).toContain('href="/login"');
  expect(guest).toContain('href="/pricing"');
  expect(guest).not.toMatch(/href="\/profile"|Sign out|jobs-product-menu/);
  const signed = renderToStaticMarkup(
    <ProductNavigation
      path="/jobs/india/bengaluru/company"
      account={{ ...account, userId: "controlled" }}
      onSignOut={() => {}}
    />,
  );
  for (const route of [
    "/profile",
    "/settings",
    "/settings#settings-subscription",
    "/pricing",
  ])
    expect(signed).toContain('href="' + route + '"');
  expect(signed).toContain("Sign out");
  expect(signed).not.toContain('href="/login"');
  expect(signed).toContain('href="/companies" aria-current="page"');
});
const input = {
  userId: "controlled",
  available: true,
  busy: false,
  error: "",
  returnPath: "/jobs/controlled/role",
  access: { paid: false, remaining: 3, unlocked: false, urls: [] },
};
it("preserves real allowance, repeat-access, paid and expiry presentations without a pretend setup gate", () => {
  expect(applicationPresentation(input).kind).toBe("free");
  expect(applicationPresentation({ ...input, userId: null }).kind).toBe(
    "guest",
  );
  expect(applicationPresentation({ ...input, available: false }).disabled).toBe(
    true,
  );
  expect(applicationPresentation({ ...input, busy: true }).kind).toBe(
    "checking",
  );
  expect(applicationPresentation({ ...input, error: "controlled" }).kind).toBe(
    "error",
  );
  expect(
    applicationPresentation({
      ...input,
      access: { ...input.access, remaining: 0 },
    }).kind,
  ).toBe("exhausted");
  const unlocked = {
    ...input.access,
    remaining: 0,
    unlocked: true,
    urls: [{ label: "Apply", url: "https://controlled.invalid/apply" }],
  };
  expect(applicationPresentation({ ...input, access: unlocked }).kind).toBe(
    "unlocked",
  );
  expect(
    applicationPresentation({ ...input, access: { ...unlocked, paid: true } })
      .kind,
  ).toBe("paid");
  expect(
    applicationPresentation({ ...input, userId: null, access: unlocked }).href,
  ).toMatch(/^\/login/);
  expect(
    applicationPresentation({ ...input, access: { ...unlocked, urls: [] } })
      .kind,
  ).toBe("error");
  expect(
    applicationPresentation({
      ...input,
      access: {
        ...unlocked,
        urls: [{ label: "Unsafe", url: "javascript:alert(1)" }],
      },
    }).kind,
  ).toBe("error");
  expect(JSON.stringify(applicationPresentation(input))).not.toContain("setup");
});
