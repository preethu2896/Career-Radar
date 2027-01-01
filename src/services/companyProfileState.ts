import { catalogueCompany, catalogueRequest } from "./publicCatalogueClient.js";
import { loadOpportunity, type Opportunity } from "./candidateWorkspace.js";
import { splitJobDescription } from "./jobDescription.js";
import type { LocalCompanyRecord } from "./localCompanyRepository.js";
export type ProfileCompany = LocalCompanyRecord & { liveJobCount?: number };
export type ProfileJobs = {
  rows: Opportunity[];
  total?: number;
  nextCursor?: string | null;
  cursorReset?: boolean;
  validUntil?: string;
  searchNotice?: string;
};
export type ProfileFilters = { query: string; workMode: string; sort: string };
export const DEFAULT_PROFILE_FILTERS: ProfileFilters = {
  query: "",
  workMode: "",
  sort: "posted",
};
export function readProfileLocation(search: string) {
  const p = new URLSearchParams(search),
    n = Number(p.get("page") ?? 1);
  return {
    filters: {
      query: (p.get("query") ?? "").slice(0, 160),
      workMode: ["Remote", "Hybrid", "Onsite"].includes(p.get("workMode") ?? "")
        ? p.get("workMode")!
        : "",
      sort: p.get("sort") === "checked" ? "checked" : "posted",
    },
    page: Number.isSafeInteger(n) && n > 0 ? n : 1,
  };
}
export function profileLocation(path: string, f: ProfileFilters, page: number) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f))
    if (v && v !== DEFAULT_PROFILE_FILTERS[k as keyof ProfileFilters])
      p.set(k, v);
  if (page > 1) p.set("page", String(page));
  return path + (p.size ? "?" + p : "");
}
export function profileKey(id: string, f: ProfileFilters) {
  return JSON.stringify([
    id,
    f.query.trim().toLowerCase().replace(/\s+/g, " "),
    f.workMode,
    f.sort,
  ]);
}
function healthy(v: unknown): v is Record<string, unknown> {
  return (
    !!v &&
    typeof v === "object" &&
    !("code" in v) &&
    !(v as any).error &&
    (v as any).available !== false &&
    (v as any).success !== false
  );
}
function optionalText(v: Record<string, unknown>, keys: string[]) {
  return keys.every((k) => v[k] == null || typeof v[k] === "string");
}
export function usableProfileCompany(
  v: unknown,
): v is { company: ProfileCompany | null } {
  if (!healthy(v) || !("company" in v)) return false;
  const c = v.company;
  if (
    c &&
    typeof c === "object" &&
    (!optionalText(c as Record<string, unknown>, [
      "description",
      "industry",
      "city",
      "country",
      "website",
      "logoUrl",
      "profilePath",
      "headquarters",
      "location",
    ]) ||
      ((c as any).cityAssociations != null &&
        (!Array.isArray((c as any).cityAssociations) ||
          !(c as any).cityAssociations.every(
            (r: unknown) =>
              r &&
              typeof r === "object" &&
              optionalText(r as Record<string, unknown>, [
                "city",
                "datasetCity",
              ]),
          ))))
  )
    return false;
  return (
    c === null ||
    (!!c &&
      typeof c === "object" &&
      typeof (c as any).id === "string" &&
      !!(c as any).id.trim() &&
      typeof (c as any).name === "string" &&
      !!(c as any).name.trim())
  );
}
export function usableProfileJobs(v: unknown): v is ProfileJobs {
  if (
    !healthy(v) ||
    !Array.isArray(v.rows) ||
    v.rows.length > 15 ||
    (v.searchNotice != null && typeof v.searchNotice !== "string")
  )
    return false;
  return (
    v.rows.every(
      (r) =>
        r &&
        typeof r === "object" &&
        typeof r.id === "string" &&
        !!r.id &&
        typeof r.title === "string" &&
        !!r.title &&
        typeof r.company_name === "string" &&
        optionalText(r, [
          "location",
          "work_mode",
          "employment_type",
          "salary",
          "published_at",
          "description",
          "company_slug",
          "role_slug",
        ]),
    ) &&
    (v.nextCursor == null ||
      (typeof v.nextCursor === "string" && !!v.nextCursor)) &&
    (v.rows.length > 0 || (v.total === 0 && !v.nextCursor))
  );
}
export function profileCount(v: unknown): number | null {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
}
export async function loadProfileCompany(
  path: string,
  signal: AbortSignal,
  refresh = false,
) {
  const v = await catalogueCompany(path, signal, refresh);
  if (!usableProfileCompany(v))
    throw Error("Company details could not be loaded.");
  return v.company;
}
export async function loadProfileJobs(
  id: string,
  filters: ProfileFilters,
  cursor: string | null | undefined,
  signal: AbortSignal,
  refresh = false,
) {
  const v = await catalogueRequest<unknown>(
    "jobs",
    { companyId: id, ...filters, limit: 15, cursor: cursor ?? undefined },
    signal,
    refresh,
  );
  if (!usableProfileJobs(v)) throw Error("Roles could not be loaded.");
  return v;
}
export async function loadProfileOverview(
  company: ProfileCompany,
  jobs: Opportunity[],
  signal: AbortSignal,
  refresh = false,
) {
  if (company.description) return company.description;
  const existing = jobs
    .map((j) => splitJobDescription(j.description, company.name).companyText)
    .find(Boolean);
  if (existing) return existing;
  if (!jobs[0]) return null;
  const full = await loadOpportunity(jobs[0].id, signal, refresh);
  return full
    ? splitJobDescription(full.description, company.name).companyText || null
    : null;
}
type Entry = {
  at: number;
  cursors: Map<number, string | null>;
  pages: Map<number, { value: ProfileJobs; at: number; bytes: number }>;
};
/** Public response chains only: four queries, twenty cursors each, <=4MB retained text estimate. */
export class ProfilePageCache {
  private entries = new Map<string, Entry>();
  entry(key: string, now = Date.now()) {
    let e = this.entries.get(key);
    if (e && now - e.at > 300000) {
      this.entries.delete(key);
      e = undefined;
    }
    if (!e) e = { at: now, cursors: new Map([[1, null]]), pages: new Map() };
    this.entries.delete(key);
    this.entries.set(key, e);
    while (this.entries.size > 4)
      this.entries.delete(this.entries.keys().next().value!);
    return e;
  }
  get(key: string, page: number, now = Date.now()) {
    const c = this.entry(key, now).pages.get(page);
    return c &&
      now - c.at < 30000 &&
      (!c.value.validUntil || Date.parse(c.value.validUntil) > now)
      ? c.value
      : null;
  }
  put(key: string, page: number, value: ProfileJobs, now = Date.now()) {
    if (page < 1 || page > 20 || !usableProfileJobs(value)) return;
    const e = this.entry(key, now);
    e.at = now;
    for (const n of [...e.cursors.keys()]) if (n > page) e.cursors.delete(n);
    for (const n of [...e.pages.keys()]) if (n > page) e.pages.delete(n);
    const bytes = JSON.stringify(value).length * 2;
    if (bytes <= 4 * 1024 * 1024) e.pages.set(page, { value, at: now, bytes });
    if (value.nextCursor && page < 20)
      e.cursors.set(page + 1, value.nextCursor);
    while (
      [...this.entries.values()].reduce(
        (s, x) => s + [...x.pages.values()].reduce((n, p) => n + p.bytes, 0),
        0,
      ) >
      4 * 1024 * 1024
    ) {
      const oldest = [...this.entries.values()].find((x) => x.pages.size);
      if (!oldest) break;
      oldest.pages.delete(oldest.pages.keys().next().value!);
    }
  }
  cursor(key: string, page: number) {
    return this.entry(key).cursors.get(page);
  }
  reachable(key: string) {
    return [...this.entry(key).cursors.keys()].sort((a, b) => a - b);
  }
  clear(key: string) {
    this.entries.delete(key);
  }
}
export const profilePages = new ProfilePageCache();

export function profilePageTotal(value: ProfileJobs | null, page: number) {
  if (!value || value.searchNotice) return null;
  const total = profileCount(value.total),
    seen = (page - 1) * 15 + value.rows.length;
  return total !== null && total >= seen && (!value.nextCursor || total > seen)
    ? total
    : null;
}
