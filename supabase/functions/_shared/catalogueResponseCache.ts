const parameters: Record<string, readonly string[]> = {
  jobs: [
    "query",
    "company",
    "companyId",
    "exclude",
    "location",
    "workMode",
    "experience",
    "sort",
    "posted",
    "offset",
    "cursor",
    "limit",
  ],
  job: ["id", "company", "role"],
  company: ["id", "path"],
  companies: [
    "query",
    "city",
    "industry",
    "added",
    "sort",
    "offset",
    "cursor",
    "limit",
  ],
  facets: [],
  company_facets: [],
  counts: [],
};
/** Only anonymous catalogue reads may enter this cache, never access checks or saved lists. */
export function publicCatalogueCacheKey(url: URL): string | null {
  const action = url.searchParams.get("action") ?? "jobs",
    allowed = parameters[action];
  if (!allowed) return null;
  const seen = new Set<string>();
  for (const [key] of url.searchParams) {
    if (seen.has(key)) return null;
    seen.add(key);
    if (key !== "action" && !allowed.includes(key)) return null;
  }
  const params = new URLSearchParams(url.searchParams);
  if (params.get("offset") === "0") params.delete("offset");
  for (const key of ["query", "location", "company", "city"])
    if (params.has(key))
      params.set(
        key,
        params
          .get(key)!
          .normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/\bbangalore\b/g, "bengaluru")
          .replace(/\s+/g, " ")
          .trim(),
      );
  params.set("action", action);
  params.sort();
  return url.origin + url.pathname + "?" + params.toString();
}
export function publicCatalogueCacheAge(
  action: string,
  value: any,
  now = Date.now(),
): number {
  let age = ["facets", "company_facets", "counts", "companies"].includes(action)
    ? 43200000
    : 43200000;
  const jobs =
    action === "job" ? [value?.job] : action === "jobs" ? value?.rows : [];
  for (const job of jobs ?? []) {
    if (job?.status === "OPEN") {
      const checked = Date.parse(job.last_checked_at ?? "");
      if (!Number.isFinite(checked)) return 0;
      age = Math.min(age, checked + 72 * 3600000 - now);
    }
  }
  if (value?.validUntil)
    age = Math.min(age, Date.parse(value.validUntil) - now);
  return Math.max(0, age);
}
export class PublicCatalogueCache {
  private entries = new Map<string, { text: string; expires: number }>();
  private bytes = 0;
  constructor(
    private maxBytes = 4 * 1024 * 1024,
    private maxEntries = 48,
  ) {}
  get(key: string | null, now = Date.now()): string | null {
    return this.getEntry(key, now)?.text ?? null;
  }
  getEntry(
    key: string | null,
    now = Date.now(),
  ): { text: string; expires: number } | null {
    if (!key) return null;
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (entry.expires <= now) {
      this.remove(key);
      return null;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return { ...entry };
  }
  set(key: string | null, text: string, age: number, now = Date.now()) {
    if (!key || age <= 0 || text.length * 2 > Math.min(3000000, this.maxBytes))
      return;
    this.remove(key);
    while (
      this.entries.size &&
      (this.entries.size >= this.maxEntries ||
        this.bytes + text.length * 2 > this.maxBytes)
    )
      this.remove(this.entries.keys().next().value!);
    this.entries.set(key, { text, expires: now + age });
    this.bytes += text.length * 2;
  }
  private remove(key: string) {
    const old = this.entries.get(key);
    if (old) {
      this.bytes -= old.text.length * 2;
      this.entries.delete(key);
    }
  }
}

/** Bound distinct pending public reads, and share identical work in this worker.
 * This is not a distributed quota or a replacement for the shared CDN cache.
 * Failures are shared only while pending; they never become cached successes.
 */
export class CatalogueBusyError extends Error {
  constructor() {
    super("CATALOGUE_BUSY");
  }
}
export class PublicCatalogueFlights<T> {
  private pending = new Map<string, Promise<T>>();
  constructor(private maxPending = 64) {}
  run(key: string | null, load: () => Promise<T>): Promise<T> {
    if (!key) return Promise.resolve().then(load);
    const existing = this.pending.get(key);
    if (existing) return existing;
    if (this.pending.size >= this.maxPending)
      return Promise.reject(new CatalogueBusyError());
    const task = Promise.resolve()
      .then(load)
      .finally(() => {
        this.pending.delete(key);
      });
    this.pending.set(key, task);
    return task;
  }
}
