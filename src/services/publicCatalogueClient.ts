import { shortJobSearchResult } from "../../supabase/functions/_shared/catalogueSearch.js";
import { blockedCatalogueMessage } from "./catalogueAvailability.js";
import {
  PublicCatalogueCache,
  publicCatalogueCacheKey,
  publicCatalogueCacheAge,
} from "../../supabase/functions/_shared/catalogueResponseCache.js";
import type { Opportunity } from "./candidateWorkspace.js";
import type { JobFilters } from "./discovery.js";
import type { LocalCompanyRecord } from "./localCompanyRepository.js";
export const catalogueUrl =
  import.meta.env.VITE_PUBLIC_CATALOGUE_URL?.trim() ?? "";
export const catalogueEnabled = Boolean(catalogueUrl);
const responseCache = new PublicCatalogueCache();
export async function catalogueRequest<T>(
  action: string,
  values: Record<string, string | number | boolean | undefined> = {},
  signal?: AbortSignal,
  refresh = false,
): Promise<T> {
  const url = new URL(catalogueUrl);
  url.searchParams.set("action", action);
  for (const [k, v] of Object.entries(values))
    if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  if (signal?.aborted) throw signal.reason;
  const cacheKey = publicCatalogueCacheKey(url),
    cached = responseCache.get(cacheKey);
  if (cached && !refresh) return JSON.parse(cached) as T;
  const guarded = shortJobSearchResult(url);
  if (guarded) {
    responseCache.set(cacheKey, JSON.stringify(guarded), 30000);
    return guarded as T;
  }
  const useProxy =
    import.meta.env.PROD && typeof window !== "undefined" && cacheKey !== null;
  const target = useProxy
    ? new URL("/api/catalogue" + url.search, window.location.origin)
    : url;
  const deadline = AbortSignal.timeout(20000);
  const requestSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  try {
    const response = await fetch(
      url.href.length > 2000 ? catalogueUrl : target,
      url.href.length > 2000
        ? {
            signal: requestSignal,
            cache: refresh ? "reload" : "default",
            method: "POST",
            headers: {
              accept: "application/json",
              "content-type": "application/json",
            },
            body: JSON.stringify({ action, ...values }),
          }
        : {
            signal: requestSignal,
            cache: refresh ? "reload" : "default",
            headers: { accept: "application/json" },
          },
    );
    if (!response.ok) {
      if (response.status === 400 && values.cursor)
        throw Error("CATALOGUE_CURSOR_EXPIRED");
      let blocked = false;
      try {
        blocked = (await response.json()).code === "CATALOGUE_READS_BLOCKED";
      } catch {}
      throw Error(
        blocked
          ? blockedCatalogueMessage()
          : "Current catalogue could not be loaded. Please retry.",
      );
    }
    const value = (await response.json()) as T;
    responseCache.set(
      cacheKey,
      JSON.stringify(value),
      Math.min(30000, publicCatalogueCacheAge(action, value)),
    );
    return value;
  } catch (error) {
    if (deadline.aborted && !signal?.aborted)
      throw Error("The catalogue is taking too long. Please retry.");
    throw error;
  }
}
export type PublicJobPage = {
  rows: Opportunity[];
  total: number;
  postedCounts: Record<string, number>;
  remoteTotal?: number;
  nextCursor?: string | null;
  searchNotice?: string;
};
export type PublicFacets = {
  companies: Array<[string, number]>;
  featured: Array<{
    id?: string;
    logoUrl?: string | null;
    name: string;
    count: number;
    location: string | null;
  }>;
  total: number;
  locations?: string[];
};
let facetFlight: Promise<PublicFacets> | null = null,
  facets: { at: number; value: PublicFacets } | null = null;
export function catalogueFacets() {
  if (facets && Date.now() - facets.at < 60000)
    return Promise.resolve(facets.value);
  facetFlight ??= catalogueRequest<PublicFacets>("facets")
    .then((value) => {
      facets = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      facetFlight = null;
    });
  return facetFlight;
}
export const catalogueJobs = (
  filters: JobFilters,
  cursor: string | null = null,
  signal?: AbortSignal,
  refresh = false,
) =>
  catalogueRequest<PublicJobPage>(
    "jobs",
    { ...filters, cursor: cursor ?? undefined, limit: 24 },
    signal,
    refresh,
  );
export const catalogueCompany = (
  path: string,
  signal?: AbortSignal,
  refresh = false,
) =>
  catalogueRequest<{ company: LocalCompanyRecord | null }>(
    "company",
    path.startsWith("/companies/")
      ? { id: decodeURIComponent(path.slice(11)) }
      : { path },
    signal,
    refresh,
  );
