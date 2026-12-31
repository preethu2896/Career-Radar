import { explicitlyAcceptsFreshers } from "../../supabase/functions/_shared/jobEligibility.js";
import { safeExternalUrl } from "../domain/normalize.js";
import { supabase, type Profile } from "./auth.js";
import { canonicalLocation, normalizeSearchText } from "./directoryPolicy.js";
import { parseJobPath } from "./jobUrls.js";
import { catalogueEnabled, catalogueRequest } from "./publicCatalogueClient.js";
export type Opportunity = {
  has_verified_source?: boolean;
  company_slug?: string | null;
  company_id?: string | null;
  company_logo_url?: string | null;
  company_profile_path?: string | null;
  role_slug?: string | null;
  feed_board_id?: string | null;
  employment_type?: string | null;
  id: string;
  company_name: string;
  title: string;
  location: string | null;
  work_mode: string | null;
  experience_requirement: string | null;
  education_requirement: string | null;
  graduation_requirement: string | null;
  marks_requirement: string | null;
  salary: string | null;
  description: string | null;
  application_instructions: string | null;
  skills: string[];
  source_url: string;
  application_url: string | null;
  contact_email: string | null;
  contact_source_url: string | null;
  source_kind: "OFFICIAL" | "PUBLIC_POST" | "UNKNOWN";
  status: "OPEN" | "CLOSED" | "UNKNOWN";
  published_at: string | null;
  first_seen_at: string;
  last_checked_at: string | null;
};
export function isRecentOpening(job: Opportunity, now = Date.now()) {
  const checked = Date.parse(job.last_checked_at ?? "");
  return (
    job.status === "OPEN" &&
    job.source_kind !== "UNKNOWN" &&
    Number.isFinite(checked) &&
    checked <= now + (job.feed_board_id ? 5 * 60000 : 0) &&
    now - checked <= (job.feed_board_id ? 3 : 14) * 86400000 &&
    (job.has_verified_source === true ||
      Boolean(safeExternalUrl(job.source_url)))
  );
}
export { explicitlyAcceptsFreshers } from "../../supabase/functions/_shared/jobEligibility.js";
export function explainOpportunity(job: Opportunity, profile: Profile) {
  const norm = (value: string) =>
    normalizeSearchText(value)
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const title = norm(job.title);
  const roles = profile.target_roles.filter(
    (role) => title.includes(norm(role)) || norm(role).includes(title),
  );
  const matchedSkills = profile.skills.filter((skill) =>
    job.skills.some((value) => norm(value) === norm(skill)),
  );
  const cities = profile.preferred_cities.filter((city) =>
    norm(job.location ?? "").includes(norm(city)),
  );
  const mode = profile.work_preferences.find(
    (value) => norm(value) === norm(job.work_mode ?? ""),
  );
  const reasons = [
    ...(roles.length ? [`Role: ${roles.join(", ")}`] : []),
    ...(matchedSkills.length ? [`Skills: ${matchedSkills.join(", ")}`] : []),
    ...(cities.length
      ? [`Location: ${[...new Set(cities.map(canonicalLocation))].join(", ")}`]
      : []),
    ...(mode ? [`Work mode: ${mode}`] : []),
  ];
  const experience = job.experience_requirement ?? "";
  const acceptsFreshers = explicitlyAcceptsFreshers(experience);
  const missing = [
    !experience && "Experience not stated",
    !job.education_requirement && "Degree requirements not stated",
    !job.graduation_requirement && "Graduation years not stated",
    !job.marks_requirement && "Marks requirements not stated",
  ].filter((value): value is string => Boolean(value));
  const gap =
    profile.career_stage === "Student / Fresher" &&
    !acceptsFreshers &&
    Boolean(experience)
      ? `Check experience: ${experience}`
      : null;
  return {
    reasons,
    missing,
    gap,
    acceptsFreshers,
    relevant: roles.length > 0 || matchedSkills.length > 0,
  };
}
function displayOpportunity<T extends { location: string | null }>(job: T): T {
  return job.location
    ? { ...job, location: canonicalLocation(job.location) }
    : job;
}
export async function loadOpportunities(): Promise<Opportunity[]> {
  if (!supabase) return [];
  const jobs: Opportunity[] = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const { data, error } = await supabase
      .from("career_opportunities")
      .select("*")
      .eq("publication_state", "PUBLISHED")
      .eq("status", "OPEN")
      .order("last_checked_at", { ascending: false, nullsFirst: false })
      .order("id")
      .range(offset, offset + 999);
    if (error) throw new Error("Openings could not be loaded. Please retry.");
    jobs.push(...((data ?? []) as Opportunity[]));
    if (!data || data.length < 1000) break;
  }
  return jobs.map(displayOpportunity);
}
function opportunityResult(value: {
  job: Opportunity | null;
}): Opportunity | null {
  if (
    !value ||
    typeof value !== "object" ||
    ("code" in value && value.code === "CATALOGUE_READS_BLOCKED") ||
    ("error" in value && value.error) ||
    !("job" in value) ||
    value.job === undefined
  )
    throw new Error("This opening could not be loaded. Please retry.");
  const job = value.job;
  if (
    job !== null &&
    (typeof job !== "object" ||
      typeof job.id !== "string" ||
      typeof job.title !== "string" ||
      typeof job.company_name !== "string")
  )
    throw new Error("This opening could not be loaded. Please retry.");
  return job;
}
export async function loadOpportunity(
  id: string,
  signal?: AbortSignal,
  refresh = false,
): Promise<Opportunity | null> {
  if (catalogueEnabled)
    return opportunityResult(
      await catalogueRequest<{ job: Opportunity | null }>(
        "job",
        { id },
        signal,
        refresh,
      ),
    );
  if (
    !supabase ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    return null;
  const { data, error } = await supabase
    .from("career_opportunities")
    .select("*")
    .eq("publication_state", "PUBLISHED")
    .eq("id", id)
    .abortSignal(signal ?? new AbortController().signal)
    .maybeSingle();
  if (error) throw new Error("This opening could not be loaded. Please retry.");
  return data ? displayOpportunity(data as Opportunity) : null;
}
export function publishedContact(job: Opportunity) {
  return job.contact_email &&
    /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(job.contact_email) &&
    safeExternalUrl(job.contact_source_url)
    ? job.contact_email
    : null;
}

/** Exact count and a small preview from the same fresh public feed as the board. */
export async function loadCompanyOpenings(
  job: Opportunity,
  signal?: AbortSignal,
  refresh = false,
): Promise<{ jobs: Opportunity[]; total: number }> {
  if (catalogueEnabled) {
    const page = await catalogueRequest<{ rows: Opportunity[]; total: number }>(
      "jobs",
      {
        companyId: job.company_id ?? undefined,
        company: job.company_id ? undefined : job.company_name,
        exclude: job.id,
        limit: 6,
      },
      signal,
      refresh,
    );
    if (
      !page ||
      typeof page !== "object" ||
      ("code" in page && page.code === "CATALOGUE_READS_BLOCKED") ||
      ("error" in page && page.error) ||
      !Array.isArray(page?.rows) ||
      !page.rows.every(
        (row) =>
          row &&
          typeof row.id === "string" &&
          typeof row.title === "string" &&
          typeof row.company_name === "string",
      )
    )
      throw new Error("Company openings could not be loaded.");
    return { jobs: page.rows, total: page.total };
  }
  if (!supabase) throw new Error("Company openings could not be loaded.");
  const { data, count, error } = await supabase
    .from("career_opportunities")
    .select("*", { count: "exact" })
    .eq("company_name", job.company_name)
    .eq("publication_state", "PUBLISHED")
    .eq("status", "OPEN")
    .neq("source_kind", "UNKNOWN")
    .neq("id", job.id)
    .gte("last_checked_at", new Date(Date.now() - 72 * 3600000).toISOString())
    .lte("last_checked_at", new Date(Date.now() + 5 * 60000).toISOString())
    .order("last_checked_at", { ascending: false })
    .order("id")
    .limit(6)
    .abortSignal(signal ?? new AbortController().signal);
  if (error || count === null)
    throw new Error("Company openings could not be loaded.");
  return {
    jobs: ((data ?? []) as Opportunity[]).map(displayOpportunity),
    total: count + (isRecentOpening(job) ? 1 : 0),
  };
}
export async function loadHiringCompany(
  id: string,
): Promise<{ jobs: Opportunity[]; total: number }> {
  if (
    !supabase ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    return { jobs: [], total: 0 };
  const { data, count, error } = await supabase
    .from("career_opportunities")
    .select("*", { count: "exact" })
    .eq("feed_board_id", id)
    .eq("publication_state", "PUBLISHED")
    .eq("status", "OPEN")
    .neq("source_kind", "UNKNOWN")
    .gte("last_checked_at", new Date(Date.now() - 72 * 3600000).toISOString())
    .lte("last_checked_at", new Date(Date.now() + 5 * 60000).toISOString())
    .order("last_checked_at", { ascending: false })
    .order("id")
    .limit(20);
  if (error || count === null)
    throw new Error("Company details could not be loaded.");
  return { jobs: (data ?? []) as Opportunity[], total: count };
}

export async function loadOpportunityByPath(
  path: string,
  signal?: AbortSignal,
  refresh = false,
): Promise<Opportunity | null> {
  const route = parseJobPath(path);
  if (!route) return null;
  if (catalogueEnabled)
    return opportunityResult(
      await catalogueRequest<{ job: Opportunity | null }>(
        "job",
        "id" in route
          ? { id: route.id }
          : { company: route.company, role: route.role },
        signal,
        refresh,
      ),
    );
  if (!supabase) return null;
  if ("id" in route) return loadOpportunity(route.id, signal, refresh);
  const { data, error } = await supabase
    .from("career_opportunities")
    .select("*")
    .eq("publication_state", "PUBLISHED")
    .eq("company_slug", route.company)
    .eq("role_slug", route.role)
    .abortSignal(signal ?? new AbortController().signal)
    .maybeSingle();
  if (error) throw new Error("This opening could not be loaded. Please retry.");
  return data ? displayOpportunity(data as Opportunity) : null;
}
