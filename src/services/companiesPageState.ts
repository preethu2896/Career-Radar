import { normalizeSearchText } from "./directoryPolicy.js";
import type { LocalCompanyRecord } from "./localCompanyRepository.js";
export type DirectoryCompany = LocalCompanyRecord & { liveJobCount?: number };
export type CompanyPage = {
  rows: DirectoryCompany[];
  total?: number;
  nextCursor?: string | null;
  cursorReset?: boolean;
  validUntil?: string;
};
export type CompanyFilters = {
  query: string;
  city: string;
  industry: string;
  added: string;
  sort: string;
};
export const EMPTY_COMPANY_FILTERS: CompanyFilters = {
  query: "",
  city: "",
  industry: "",
  added: "",
  sort: "recent",
};
export function readCompaniesLocation(search: string) {
  const p = new URLSearchParams(search),
    filters = {
      ...EMPTY_COMPANY_FILTERS,
      query: (p.get("q") ?? "").slice(0, 160),
      city: (p.get("city") ?? "").slice(0, 160),
      industry: (p.get("industry") ?? "").slice(0, 160),
      added: p.get("added") === "1" ? "1" : "",
      sort: p.get("sort") === "name" ? "name" : "recent",
    };
  const n = Number(p.get("page") ?? 1);
  return { filters, page: Number.isSafeInteger(n) && n > 0 ? n : 1 };
}
export function companiesLocation(f: CompanyFilters, page: number) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f))
    if (v && v !== EMPTY_COMPANY_FILTERS[k as keyof CompanyFilters])
      p.set(k === "query" ? "q" : k, v);
  if (page > 1) p.set("page", String(page));
  return "/companies" + (p.size ? "?" + p : "");
}
export function companiesQueryKey(f: CompanyFilters) {
  return JSON.stringify(
    Object.entries(f)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, k === "industry" ? v : normalizeSearchText(v)]),
  );
}
export function usableCompanyPage(v: unknown): v is CompanyPage {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  if (p.code || p.error || p.success === false || p.available === false)
    return false;
  return (
    Array.isArray(p.rows) &&
    p.rows.length <= 24 &&
    p.rows.every(
      (r) =>
        r &&
        typeof r === "object" &&
        typeof r.id === "string" &&
        r.id.trim() &&
        typeof r.name === "string" &&
        r.name.trim(),
    ) &&
    (p.nextCursor == null ||
      (typeof p.nextCursor === "string" && !!p.nextCursor)) &&
    (p.rows.length > 0 || (p.total === 0 && !p.nextCursor))
  );
}
export function reliableCompanyTotal(p: CompanyPage | null, page: number) {
  if (!usableCompanyPage(p) || !p.rows.length) return null;
  const total = p.total,
    seen = (page - 1) * 24 + p.rows.length;
  return Number.isSafeInteger(total) &&
    total! >= seen &&
    (!p.nextCursor || total! > seen)
    ? total!
    : null;
}
export function companyRoleCount(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}
export function directoryLocation(c: DirectoryCompany) {
  const values = [
    ...new Set(
      (Array.isArray(c.cityAssociations) ? c.cityAssociations : [])
        .map((v) =>
          v && typeof v === "object" ? v.datasetCity || v.city : null,
        )
        .filter(
          (v): v is string =>
            typeof v === "string" &&
            !!v.trim() &&
            !/^(unknown|unspecified)$/i.test(v),
        ),
    ),
  ];
  return (
    values.slice(0, 3).join(" · ") ||
    [c.city, c.country]
      .filter(
        (v) =>
          typeof v === "string" &&
          v.trim() &&
          !/^(unknown|unspecified)$/i.test(v),
      )
      .join(", ")
  );
}
export function companyProfileDestination(c: DirectoryCompany) {
  const path = c.profilePath;
  return typeof path === "string" &&
    (/^\/companies\/[^/?#]+$/.test(path) ||
      /^\/jobs\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+$/.test(path))
    ? path
    : "/companies/" + encodeURIComponent(c.id);
}
type Entry = {
  at: number;
  cursors: Map<number, string | null>;
  pages: Map<number, { value: CompanyPage; at: number; bytes: number }>;
};
/** Public response chains only: four queries, twenty cursors each, <=4MB retained text estimate. */
export class CompaniesPageCache {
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
  put(key: string, page: number, value: CompanyPage, now = Date.now()) {
    if (page < 1 || page > 20 || !usableCompanyPage(value)) return;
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
export const companiesPageCache = new CompaniesPageCache();
