import { EMPTY_JOB_FILTERS, type JobFilters } from "./discovery.js";
import { normalizeSearchText } from "./directoryPolicy.js";
import type { PublicJobPage } from "./publicCatalogueClient.js";
export const JOB_PAGE_SIZE = 24;
export function readJobsLocation(search: string) {
  const params = new URLSearchParams(search),
    filters = { ...EMPTY_JOB_FILTERS };
  for (const key of Object.keys(filters) as (keyof JobFilters)[]) {
    const value = params.get(key);
    if (value !== null) filters[key] = value.slice(0, 160);
  }
  if (!["checked", "posted", "company"].includes(filters.sort))
    filters.sort = "checked";
  if (!["", "Remote", "Hybrid", "Onsite"].includes(filters.workMode))
    filters.workMode = "";
  if (!["", "1", "7", "30"].includes(filters.posted)) filters.posted = "";
  if (!["", "freshers", "internship"].includes(filters.experience))
    filters.experience = "";
  const n = Number(params.get("page") ?? 1);
  return { filters, page: Number.isSafeInteger(n) && n > 0 ? n : 1 };
}
export function jobsQueryKey(filters: JobFilters) {
  return JSON.stringify(
    Object.entries({ ...EMPTY_JOB_FILTERS, ...filters })
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, normalizeSearchText(v)]),
  );
}
export function jobsLocation(filters: JobFilters, page: number) {
  const params = new URLSearchParams(
    Object.entries(filters).filter(
      ([k, v]) => Boolean(v) && v !== EMPTY_JOB_FILTERS[k as keyof JobFilters],
    ),
  );
  if (page > 1) params.set("page", String(page));
  return "/jobs" + (params.size ? "?" + params : "");
}
type Entry = {
  cursors: Map<number, string | null>;
  pages: Map<number, { value: PublicJobPage; at: number }>;
  at: number;
};
/** Public, in-memory only. At most four query chains × twenty pages; no private links. */
export class JobsPageCache {
  private entries = new Map<string, Entry>();
  entry(key: string, now = Date.now()) {
    let entry = this.entries.get(key);
    if (entry && now - entry.at > 300000) {
      this.entries.delete(key);
      entry = undefined;
    }
    if (!entry) {
      entry = { cursors: new Map([[1, null]]), pages: new Map(), at: now };
      this.entries.set(key, entry);
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    while (this.entries.size > 4)
      this.entries.delete(this.entries.keys().next().value!);
    return entry;
  }
  get(key: string, page: number, now = Date.now()) {
    const cached = this.entry(key, now).pages.get(page);
    return cached && now - cached.at < 30000 ? cached.value : null;
  }
  put(key: string, page: number, value: PublicJobPage, now = Date.now()) {
    const entry = this.entry(key, now);
    entry.at = now;
    entry.pages.set(page, { value, at: now });
    // A new generation must not leave stale later-page controls behind.
    for (const n of [...entry.cursors.keys()])
      if (n > page) entry.cursors.delete(n);
    for (const n of [...entry.pages.keys()])
      if (n > page) entry.pages.delete(n);
    if (value.nextCursor && page < 20)
      entry.cursors.set(page + 1, value.nextCursor);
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
export const jobsPageCache = new JobsPageCache();
export function pageWindow(
  pages: number[],
  selected: number,
  compact: boolean,
): Array<number | "…"> {
  const keep = pages.filter(
    (n) =>
      n === 1 ||
      n === selected ||
      (compact
        ? n === selected + 1 ||
          (selected === pages.at(-1) && n === selected - 1)
        : Math.abs(n - selected) <= 2),
  );
  const result: Array<number | "…"> = [];
  for (const n of keep) {
    const last = result.at(-1);
    if (typeof last === "number" && n - last > 1) result.push("…");
    result.push(n);
  }
  return result;
}

/** The shared router can navigate within /jobs without remounting the listing. */
export function jobsLinkLocation(href: string, origin: string) {
  try {
    const url = new URL(href, origin);
    return url.origin === origin && url.pathname === "/jobs" && !url.hash
      ? readJobsLocation(url.search)
      : null;
  } catch {
    return null;
  }
}

export function toggleJobsQuickFilter(
  filters: JobFilters,
  filter: "remote" | "day",
): JobFilters {
  return filter === "remote"
    ? { ...filters, workMode: filters.workMode === "Remote" ? "" : "Remote" }
    : { ...filters, posted: filters.posted === "1" ? "" : "1" };
}
/** Successful HTTP status alone does not confirm a usable catalogue response. */
export function usableJobsResponse(value: unknown): value is PublicJobPage {
  if (!value || typeof value !== "object") return false;
  const page = value as Record<string, unknown>;
  if (
    page.code === "CATALOGUE_READS_BLOCKED" ||
    page.error ||
    page.success === false ||
    page.available === false
  )
    return false;
  return (
    Array.isArray(page.rows) &&
    page.rows.every(
      (row) =>
        row &&
        typeof row === "object" &&
        typeof row.id === "string" &&
        typeof row.title === "string" &&
        typeof row.company_name === "string",
    )
  );
}
/** Count is optional: never substitute a zero for missing/inconsistent evidence. */
export function reliableJobsTotal(page: PublicJobPage | null): number | null {
  if (!usableJobsResponse(page) || page.searchNotice || !page.rows.length)
    return null;
  const total = page.total;
  return Number.isSafeInteger(total) &&
    total > 0 &&
    total >= page.rows.length &&
    (!page.nextCursor || total > page.rows.length)
    ? total
    : null;
}
