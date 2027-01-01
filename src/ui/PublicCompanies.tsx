import { useEffect, useRef, useState } from "react";
import { catalogueRequest } from "../services/publicCatalogueClient.js";
import { loadCompanySearchOptions } from "../services/searchCatalog.js";
import { normalizeSearchText } from "../services/directoryPolicy.js";
import {
  companiesLocation,
  companiesQueryKey,
  companiesPageCache,
  readCompaniesLocation,
  usableCompanyPage,
  type CompanyPage,
  type CompanyFilters,
} from "../services/companiesPageState.js";
import { CompaniesDirectory } from "./CompaniesDirectory.js";
const initial = () => readCompaniesLocation(location.search);
export function PublicCompanies() {
  const [state, setState] = useState(initial),
    [data, setData] = useState<CompanyPage | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [unavailable, setUnavailable] = useState(false),
    [revision, setRevision] = useState(0),
    [facets, setFacets] = useState<{
      locations: string[];
      industries: string[];
    } | null>(null),
    [facetError, setFacetError] = useState(false),
    [facetRevision, setFacetRevision] = useState(0),
    [options, setOptions] = useState<{ value: string; kind: string }[]>([]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const restoring = useRef(false),
    pendingScroll = useRef<number | null>(null),
    refreshFirst = useRef(false),
    suggestionFlight = useRef(false),
    identity = useRef("");
  const { filters, page } = state,
    key = companiesQueryKey(filters);
  useEffect(() => {
    const restore = () => {
      restoring.current = true;
      pendingScroll.current = history.state?.companiesScroll ?? null;
      setState(initial());
      setRevision(0);
    };
    addEventListener("popstate", restore);
    return () => removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    let active = true;
    const follow = (event: MouseEvent) => {
      if (
        event.button ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const a =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (!(a instanceof HTMLAnchorElement) || a.target || a.download) return;
      const u = new URL(a.href);
      if (u.origin !== location.origin || u.pathname !== "/companies" || u.hash)
        return;
      queueMicrotask(() => {
        if (!active || location.href !== u.href) return;
        restoring.current = false;
        pendingScroll.current = 0;
        const next = readCompaniesLocation(u.search);
        setState((s) =>
          companiesLocation(s.filters, s.page) ===
          companiesLocation(next.filters, next.page)
            ? s
            : next,
        );
        setRevision(0);
      });
    };
    document.addEventListener("click", follow);
    return () => {
      active = false;
      document.removeEventListener("click", follow);
    };
  }, []);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setFacetError(false);
    void catalogueRequest<unknown>(
      "company_facets",
      {},
      controller.signal,
      facetRevision > 0,
    )
      .then((value) => {
        if (!active) return;
        const v = value as Record<string, unknown>;
        if (
          !v ||
          v.code ||
          v.error ||
          !Array.isArray(v.industries) ||
          !Array.isArray(v.locations) ||
          ![...v.industries, ...v.locations].every((x) => typeof x === "string")
        )
          throw Error();
        setFacets({
          industries: v.industries as string[],
          locations: v.locations as string[],
        });
      })
      .catch(() => {
        if (active) setFacetError(true);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [facetRevision]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setUnavailable(false);
    setData(null);
    const timer = setTimeout(
      () => {
        const url = companiesLocation(filters, page);
        if (!restoring.current && location.pathname + location.search !== url) {
          history.replaceState(
            { ...history.state, companiesScroll: scrollY },
            "",
            location.href,
          );
          history.pushState({}, "", url);
        }
        restoring.current = false;
        const cursor = companiesPageCache.cursor(key, page);
        if (page > 20 || (page > 1 && cursor === undefined)) {
          setUnavailable(true);
          setLoading(false);
          return;
        }
        const refresh = revision > 0 || (page === 1 && refreshFirst.current),
          cached = !refresh ? companiesPageCache.get(key, page) : null;
        void (
          cached
            ? Promise.resolve(cached)
            : catalogueRequest<unknown>(
                "companies",
                { ...filters, cursor: cursor ?? undefined, limit: 24 },
                controller.signal,
                refresh,
              )
        )
          .then((value) => {
            if (!active) return;
            if (!usableCompanyPage(value)) {
              refreshFirst.current = true;
              throw Error("INVALID_RESPONSE");
            }
            if (value.cursorReset && page > 1) {
              companiesPageCache.clear(key);
              refreshFirst.current = true;
              setUnavailable(true);
              return;
            }
            if (!cached) companiesPageCache.put(key, page, value);
            refreshFirst.current = false;
            identity.current = key + ":" + page;
            setData(value);
            if (pendingScroll.current !== null) {
              const y = pendingScroll.current;
              pendingScroll.current = null;
              requestAnimationFrame(() => {
                if (active) scrollTo({ top: y, behavior: "instant" });
              });
            }
          })
          .catch((reason) => {
            if (!active) return;
            if (
              reason instanceof Error &&
              reason.message === "CATALOGUE_CURSOR_EXPIRED"
            ) {
              companiesPageCache.clear(key);
              refreshFirst.current = true;
              setUnavailable(true);
            } else setError("We couldn’t load companies. Try again.");
          })
          .finally(() => {
            if (active) setLoading(false);
          });
      },
      page === 1 ? 400 : 0,
    );
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [filters, page, key, revision]);
  // Preserve raw edits; normalization belongs to cache/request identity, not input state.
  const commit = (next: CompanyFilters) => {
    setState((s) =>
      (Object.keys(next) as (keyof CompanyFilters)[]).every(
        (k) => s.filters[k] === next[k],
      )
        ? s
        : { filters: next, page: 1 },
    );
    setRevision(0);
  };
  const suggest = () => {
    if (suggestionFlight.current || options.length) return;
    suggestionFlight.current = true;
    void loadCompanySearchOptions()
      .then(
        (v) =>
          alive.current &&
          setOptions([
            ...v.names.map((value) => ({ value, kind: "Company" })),
            ...v.industries.map((value) => ({ value, kind: "Industry" })),
          ]),
      )
      .catch(() => {})
      .finally(() => {
        suggestionFlight.current = false;
      });
  };
  const choices = [
    ...options,
    ...(data?.rows ?? []).map((c) => ({ value: c.name, kind: "Company" })),
    ...(facets?.industries ?? []).map((value) => ({ value, kind: "Industry" })),
  ];
  return (
    <CompaniesDirectory
      filters={filters}
      data={identity.current === key + ":" + page ? data : null}
      loading={loading}
      error={error}
      unavailable={unavailable}
      page={page}
      pages={companiesPageCache.reachable(key)}
      facets={facets}
      facetError={facetError}
      retryFacets={() => setFacetRevision((v) => v + 1)}
      choices={choices}
      onSuggest={suggest}
      onChange={commit}
      onPage={(n) => {
        pendingScroll.current = Math.max(
          0,
          (document
            .querySelector(".companies-directory")
            ?.getBoundingClientRect().top ?? 0) +
            scrollY -
            80,
        );
        setState((s) => ({ ...s, page: n }));
        setRevision(0);
      }}
      onRetry={() => setRevision((v) => v + 1)}
      onRecover={() => {
        companiesPageCache.clear(key);
        refreshFirst.current = true;
        setState((s) => ({ ...s, page: 1 }));
        setRevision((v) => v + 1);
      }}
      onSubmit={(value) => {
        if (normalizeSearchText(value) !== normalizeSearchText(filters.query))
          commit({ ...filters, query: value });
        else if (error) setRevision((v) => v + 1);
      }}
    />
  );
}
