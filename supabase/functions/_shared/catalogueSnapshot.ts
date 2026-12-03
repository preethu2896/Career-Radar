import { searchKey } from "./publicCatalogue.ts";
import {
  normaliseJobSearchAliases,
  shortJobSearchResult,
} from "./catalogueSearch.ts";
export type PublicSnapshot = {
  version: 1;
  createdAt: string;
  jobs: any[];
  companies: any[];
};
/** Public, sanitized catalogue only. Never used for access checks or paid destinations. */
export function snapshotRead(
  snapshot: PublicSnapshot,
  url: URL,
  now = new Date(),
): any {
  const p = url.searchParams,
    action = p.get("action") ?? "jobs",
    cutoff = new Date(now.getTime() - 72 * 3600000).toISOString();
  const metadata = { fallback: true, snapshotAt: snapshot.createdAt };
  const current = snapshot.jobs.filter(
    (j) =>
      j.status === "OPEN" &&
      j.source_enabled !== 0 &&
      j.last_checked_at >= cutoff,
  );
  const n = Math.min(100, Math.max(1, Number(p.get("limit")) || 24)),
    offset = Number(p.get("offset") ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000)
    throw Error("INVALID_QUERY");
  const text = (k: string) => searchKey(p.get(k) ?? "");
  const guarded = shortJobSearchResult(url);
  if (guarded) return { ...guarded, ...metadata };
  if (action === "job") {
    const job = current.find((j) =>
      p.has("id")
        ? j.id === p.get("id")
        : j.company_slug === p.get("company") && j.role_slug === p.get("role"),
    );
    return { job: job ?? null, ...metadata };
  }
  if (action === "company")
    return {
      company:
        snapshot.companies.find((c) =>
          p.has("id") ? c.id === p.get("id") : c.profilePath === p.get("path"),
        ) ?? null,
      ...metadata,
    };
  if (action === "companies") {
    const q = text("query"),
      city = text("city"),
      industry = p.get("industry");
    const rows = snapshot.companies.filter(
      (c) =>
        (!q || searchKey(c.name + " " + (c.industry ?? "")).includes(q)) &&
        (!city ||
          searchKey((c.city ?? "") + " " + (c.country ?? "")).includes(city)) &&
        (!industry || c.industry === industry) &&
        (!p.get("added") || !!c.addedAt),
    );
    rows.sort((a, b) =>
      p.get("sort") === "name"
        ? searchKey(a.name).localeCompare(searchKey(b.name))
        : (b.addedAt ?? "").localeCompare(a.addedAt ?? "") ||
          searchKey(a.name).localeCompare(searchKey(b.name)),
    );
    return {
      rows: rows.slice(offset, offset + n),
      total: rows.length,
      ...metadata,
    };
  }
  if (action === "counts")
    return { companies: snapshot.companies.length, ...metadata };
  if (action === "company_facets")
    return {
      total: snapshot.companies.length,
      added: snapshot.companies.filter((c) => c.addedAt).length,
      industries: [
        ...new Set(snapshot.companies.map((c) => c.industry).filter(Boolean)),
      ].sort(),
      locations: [
        ...new Set(
          snapshot.companies
            .flatMap((c) => [c.city, c.country])
            .filter(Boolean),
        ),
      ].sort(),
      ...metadata,
    };
  if (action === "facets") {
    const groups = new Map<string, any>();
    for (const j of current) {
      const c = groups.get(j.company_id) ?? {
        id: j.company_id,
        name: j.company_name,
        count: 0,
        location: j.location,
        logoUrl: j.company_logo_url,
      };
      c.count++;
      groups.set(j.company_id, c);
    }
    const rows = [...groups.values()];
    return {
      companies: rows
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((c) => [c.name, c.count]),
      featured: [...rows].sort((a, b) => b.count - a.count).slice(0, 3),
      total: current.length,
      locations: [...new Set(current.map((j) => j.location).filter(Boolean))],
      ...metadata,
    };
  }
  if (action !== "jobs") throw Error("FALLBACK_ACTION_UNAVAILABLE");
  const query = normaliseJobSearchAliases(text("query")),
    terms = query.match(/[\p{L}\p{N}]+/gu) ?? [];
  const match = (j: any) => {
    const hay = normaliseJobSearchAliases(
      searchKey(
        [j.title, j.company_name, j.location, ...(j.skills ?? [])].join(" "),
      ),
    );
    return (
      terms.every((t) =>
        hay.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(t)),
      ) &&
      (!text("company") ||
        searchKey(j.company_name).includes(text("company"))) &&
      (!p.get("companyId") || j.company_id === p.get("companyId")) &&
      (!p.get("exclude") || j.id !== p.get("exclude")) &&
      (!text("location") ||
        searchKey(j.location ?? "").includes(text("location"))) &&
      (!p.get("workMode") || j.work_mode === p.get("workMode")) &&
      (!p.get("experience") ||
        (p.get("experience") === "internship"
          ? /intern/i.test(j.title + " " + j.employment_type)
          : j.accepts_freshers === 1))
    );
  };
  const matched = current.filter(match);
  const postedCounts: any = { "": matched.length };
  for (const day of [1, 7, 30])
    postedCounts[day] = matched.filter(
      (j) =>
        j.published_at &&
        Date.parse(j.published_at) >= now.getTime() - day * 86400000 &&
        Date.parse(j.published_at) <= now.getTime(),
    ).length;
  const rows = matched.filter(
    (j) =>
      !p.get("posted") ||
      (j.published_at &&
        Date.parse(j.published_at) >=
          now.getTime() - Number(p.get("posted")) * 86400000 &&
        Date.parse(j.published_at) <= now.getTime()),
  );
  rows.sort((a, b) =>
    p.get("sort") === "company"
      ? searchKey(a.company_name).localeCompare(searchKey(b.company_name)) ||
        a.title.localeCompare(b.title)
      : p.get("sort") === "posted"
        ? (b.published_at ?? "").localeCompare(a.published_at ?? "") ||
          a.id.localeCompare(b.id)
        : b.last_checked_at.localeCompare(a.last_checked_at) ||
          a.id.localeCompare(b.id),
  );
  return {
    rows: rows
      .slice(offset, offset + n)
      .map(({ description, ...j }) => ({ ...j, description: null })),
    total: rows.length,
    postedCounts,
    remoteTotal: matched.filter((j) => j.work_mode === "Remote").length,
    ...metadata,
  };
}
