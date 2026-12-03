import { useEffect, useState } from "react";
import type { LocalCompanyRecord } from "../services/localCompanyRepository.js";
import { catalogueRequest } from "../services/publicCatalogueClient.js";
import { CompaniesBoard } from "./CompaniesBoard.js";
export function PublicCompanies() {
  const params = new URLSearchParams(location.search);
  const [query, setQuery] = useState(params.get("q") ?? ""),
    [city, setCity] = useState(params.get("city") ?? ""),
    [industry, setIndustry] = useState(params.get("industry") ?? ""),
    [addedOnly, setAddedOnly] = useState(params.get("added") === "1"),
    [sort, setSort] = useState(params.get("sort") ?? "recent");
  useEffect(() => {
    const restore = () => {
      const next = new URLSearchParams(location.search);
      setQuery(next.get("q") ?? "");
      setCity(next.get("city") ?? "");
      setIndustry(next.get("industry") ?? "");
      setAddedOnly(next.get("added") === "1");
      setSort(next.get("sort") ?? "recent");
      setCursor(null);
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    const next = new URLSearchParams();
    if (query) next.set("q", query);
    if (city) next.set("city", city);
    if (industry) next.set("industry", industry);
    if (addedOnly) next.set("added", "1");
    if (sort !== "recent") next.set("sort", sort);
    history.replaceState(
      {},
      "",
      location.pathname + (next.size ? "?" + next : ""),
    );
  }, [query, city, industry, addedOnly, sort]);
  const [rows, setRows] = useState<LocalCompanyRecord[]>([]),
    [total, setTotal] = useState(0),
    [cursor, setCursor] = useState<string | null>(null),
    [nextCursor, setNextCursor] = useState<string | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const [facetsReady, setFacetsReady] = useState(false);
  const [facets, setFacets] = useState<{
    total: number;
    added: number;
    industries: string[];
    locations: string[];
  }>({ total: 0, added: 0, industries: [], locations: [] });
  useEffect(() => {
    void catalogueRequest<typeof facets>("company_facets")
      .then((value) => {
        setFacets(value);
        setFacetsReady(true);
      })
      .catch(() => {});
  }, [revision]);
  useEffect(() => {
    setCursor(null);
  }, [query, city, industry, addedOnly, sort]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(cursor === null);
    setError("");
    const timeout = setTimeout(() => {
      void catalogueRequest<{
        rows: LocalCompanyRecord[];
        total: number;
        nextCursor?: string | null;
      }>(
        "companies",
        {
          query,
          city,
          industry,
          added: addedOnly ? "1" : "",
          sort,
          cursor: cursor ?? undefined,
          limit: 24,
        },
        controller.signal,
      )
        .then((page) => {
          if (active) {
            setRows((old) =>
              cursor
                ? [
                    ...old,
                    ...page.rows.filter(
                      (row) => !old.some((x) => x.id === row.id),
                    ),
                  ]
                : page.rows,
            );
            setTotal(page.total);
            setNextCursor(page.nextCursor ?? null);
          }
        })
        .catch((e) => {
          if (active && e.message === "CATALOGUE_CURSOR_EXPIRED") {
            setCursor(null);
            setRows([]);
          } else if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 400);
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timeout);
    };
  }, [query, city, industry, addedOnly, sort, cursor, revision]);
  return (
    <CompaniesBoard
      rows={rows}
      visible={rows}
      query={query}
      city={city}
      industry={industry}
      industries={facets.industries}
      addedOnly={addedOnly}
      loading={loading}
      error={error}
      limit={rows.length}
      setQuery={setQuery}
      setCity={setCity}
      setIndustry={setIndustry}
      setAddedOnly={setAddedOnly}
      more={() => {
        if (nextCursor) setCursor(nextCursor);
      }}
      retry={() => setRevision((v) => v + 1)}
      server={{
        hasMore: Boolean(nextCursor),
        countsReady: facetsReady,
        total,
        all: facets.total,
        added: facets.added,
        locations: facets.locations,
        sort,
        onSort: setSort,
      }}
    />
  );
}
