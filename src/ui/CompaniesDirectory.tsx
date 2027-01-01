import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Search,
  SlidersHorizontal,
  X,
  ChevronLeft,
  ChevronRight,
  Building2,
  MapPin,
  Check,
} from "lucide-react";
import { CompanyLogo } from "./CompanyLogo.js";
import { SearchAutocomplete, type SearchChoice } from "./SearchAutocomplete.js";
import { pageWindow } from "../services/jobsPageState.js";
import {
  EMPTY_COMPANY_FILTERS,
  companyProfileDestination,
  companyRoleCount,
  directoryLocation,
  reliableCompanyTotal,
  type CompanyFilters,
  type CompanyPage,
} from "../services/companiesPageState.js";
import { rememberSearch } from "../services/recentSearches.js";
import "./companiesDirectory.css";
type Props = {
  filters: CompanyFilters;
  data: CompanyPage | null;
  loading: boolean;
  error: string;
  unavailable: boolean;
  page: number;
  pages: number[];
  facets: { locations: string[]; industries: string[] } | null;
  facetError: boolean;
  retryFacets: () => void;
  choices: SearchChoice[];
  onSuggest: () => void;
  onChange: (f: CompanyFilters) => void;
  onPage: (n: number) => void;
  onRetry: () => void;
  onRecover: () => void;
  onSubmit: (v: string) => void;
};
export function CompaniesDirectory(p: Props) {
  const [draft, setDraft] = useState(p.filters),
    [open, setOpen] = useState(false),
    [compact, setCompact] = useState(
      () => matchMedia("(max-width:600px)").matches,
    );
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const m = matchMedia("(max-width:600px)"),
      sync = () => setCompact(m.matches);
    m.addEventListener("change", sync);
    return () => m.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const d = dialog.current;
    if (!open) {
      d?.close();
      return;
    }
    d?.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      d?.close();
      document.body.style.overflow = before;
      trigger.current?.focus();
    };
  }, [open]);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const change = (k: keyof CompanyFilters, v: string) =>
      p.onChange({ ...p.filters, [k]: v }),
    reset = () =>
      p.onChange({ ...EMPTY_COMPANY_FILTERS, sort: p.filters.sort });
  const chips = (["query", "city", "industry", "added"] as const)
    .filter((k) => p.filters[k])
    .map((k) => ({
      key: k,
      label: k === "added" ? "Newly added" : p.filters[k],
    }));
  const total = reliableCompanyTotal(p.data, p.page),
    rows = p.data?.rows ?? [],
    ready = !p.loading && !p.error && !p.unavailable && p.data;
  return (
    <div className="companies-directory">
      <header className="directory-intro">
        <h1>
          Look beyond <em>the familiar.</em>
        </h1>
        <p>
          Explore companies, understand what they do and follow the
          opportunities that fit.
        </p>
      </header>
      <form
        className="directory-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          rememberSearch("careerradar.recent.companies", p.filters.query);
          p.onSubmit(p.filters.query);
        }}
      >
        <Search size={20} aria-hidden="true" />
        <SearchAutocomplete
          id="company-query"
          maxLength={160}
          value={p.filters.query}
          onChange={(v) => change("query", v)}
          label="Search companies"
          placeholder="Search companies"
          recentKey="careerradar.recent.companies"
          showSubmitButton={false}
          onFocus={p.onSuggest}
          onSearch={p.onSubmit}
          choices={p.choices}
        />
        <button type="submit" aria-label="Submit company search">
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </form>
      <div className="directory-controls">
        <button
          ref={trigger}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            setDraft({ ...p.filters });
            setOpen(true);
          }}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          Filters
          {chips.filter((c) => c.key !== "query").length ? (
            <span className="filter-count">
              {chips.filter((c) => c.key !== "query").length}
            </span>
          ) : null}
        </button>
        <button
          aria-pressed={p.filters.added === "1"}
          onClick={() => change("added", p.filters.added ? "" : "1")}
        >
          Newly added
          {p.filters.added ? <Check size={15} aria-hidden="true" /> : null}
        </button>
      </div>
      {chips.length ? (
        <div className="filter-chips" aria-label="Active company filters">
          {chips.map((c) => (
            <button
              key={c.key}
              aria-label={
                "Remove " + (c.key === "query" ? "Search: " : "") + c.label
              }
              onClick={() => change(c.key, "")}
            >
              {c.key === "query" ? "Search: " : ""}
              {c.label}
              <X size={14} aria-hidden="true" />
            </button>
          ))}
          <button onClick={reset}>Clear all</button>
        </div>
      ) : null}
      <div className="results-toolbar">
        <h2>Companies</h2>
        <label>
          <span>Sort by</span>
          <select
            aria-label="Sort companies"
            value={p.filters.sort}
            onChange={(e) => change("sort", e.target.value)}
          >
            <option value="recent">Recently added</option>
            <option value="name">Company name</option>
          </select>
        </label>
      </div>
      <p className="results-summary" aria-live="polite">
        {p.loading
          ? "Loading companies…"
          : ready && total !== null
            ? total.toLocaleString() + (total === 1 ? " company" : " companies")
            : ""}
      </p>
      {p.loading ? (
        <div
          className="company-grid skeleton-grid"
          role="status"
          aria-label="Loading companies"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <div className="directory-card skeleton" key={i} aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </div>
          ))}
        </div>
      ) : p.unavailable ? (
        <section className="directory-state">
          <h2>This page is no longer available.</h2>
          <p>Return to the first page to continue exploring.</p>
          <button onClick={p.onRecover}>
            Return to first page <ArrowRight size={16} />
          </button>
        </section>
      ) : p.error ? (
        <section className="directory-state" role="alert">
          <Building2 size={28} aria-hidden="true" />
          <h2>We couldn’t load companies.</h2>
          <p>Try again in a moment.</p>
          <button onClick={p.onRetry}>
            Try again <ArrowRight size={16} aria-hidden="true" />
          </button>
        </section>
      ) : ready && !rows.length ? (
        <section className="directory-state">
          <Building2 size={28} aria-hidden="true" />
          <h2>No matching companies.</h2>
          <p>Try another search or clear your filters.</p>
          <button onClick={reset}>Clear search and filters</button>
        </section>
      ) : ready ? (
        <>
          <div className="company-grid">
            {rows.map((c) => {
              const place = directoryLocation(c),
                count = companyRoleCount(c.liveJobCount);
              return (
                <article className="directory-card" key={c.id}>
                  <div className="directory-card-top">
                    <CompanyLogo
                      name={c.name}
                      companyId={c.id}
                      logoUrl={c.logoUrl}
                    />
                    <div>
                      <h2>{c.name}</h2>
                      {typeof c.industry === "string" && c.industry.trim() ? (
                        <p className="industry">{c.industry}</p>
                      ) : null}
                    </div>
                  </div>
                  {typeof c.description === "string" && c.description.trim() ? (
                    <p className="company-description">{c.description}</p>
                  ) : null}
                  <div className="directory-card-bottom">
                    {place ? (
                      <p className="company-location">
                        <MapPin size={14} aria-hidden="true" />
                        {place}
                      </p>
                    ) : null}
                    {count !== null ? (
                      <span className="role-count">
                        {count.toLocaleString()}{" "}
                        {count === 1 ? "open role" : "open roles"}
                      </span>
                    ) : null}
                  </div>
                  <a
                    className="view-company"
                    href={companyProfileDestination(c)}
                  >
                    View company <ArrowRight size={16} aria-hidden="true" />
                  </a>
                </article>
              );
            })}
          </div>
          <nav
            className="company-pagination"
            aria-label="Company results pages"
          >
            <button
              disabled={p.page === 1}
              aria-label="Previous page"
              onClick={() => p.onPage(p.page - 1)}
            >
              <ChevronLeft size={16} />
              <span>Previous</span>
            </button>
            {pageWindow(p.pages, p.page, compact).map((n, i) =>
              n === "…" ? (
                <span key={"gap" + i} aria-hidden="true">
                  …
                </span>
              ) : (
                <button
                  key={n}
                  aria-label={"Page " + n}
                  aria-current={p.page === n ? "page" : undefined}
                  onClick={() => p.onPage(n)}
                >
                  {n}
                </button>
              ),
            )}
            <button
              aria-label="Next page"
              disabled={!p.data?.nextCursor || p.page >= 20}
              onClick={() => p.onPage(p.page + 1)}
            >
              <span>Next</span>
              <ChevronRight size={16} />
            </button>
          </nav>
        </>
      ) : null}
      <dialog
        ref={dialog}
        className="company-filter-sheet"
        aria-labelledby="company-filter-title"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className="filter-sheet-heading">
          <h2 id="company-filter-title">Filter companies</h2>
          <button onClick={close} aria-label="Close company filters">
            <X size={20} />
          </button>
        </div>
        <div className="filter-sheet-content">
          <label>
            Location
            <SearchAutocomplete
              label="Company location"
              placeholder="Any location"
              value={draft.city}
              onChange={(city) => setDraft({ ...draft, city })}
              choices={(p.facets?.locations ?? []).map((value) => ({
                value,
                kind: "Location",
              }))}
            />
          </label>
          <label>
            Industry
            <select
              aria-label="Company industry"
              value={draft.industry}
              onChange={(e) => setDraft({ ...draft, industry: e.target.value })}
            >
              <option value="">Any industry</option>
              {draft.industry &&
              !p.facets?.industries.includes(draft.industry) ? (
                <option>{draft.industry}</option>
              ) : null}
              {(p.facets?.industries ?? []).map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label className="filter-check">
            <input
              type="checkbox"
              checked={draft.added === "1"}
              onChange={(e) =>
                setDraft({ ...draft, added: e.target.checked ? "1" : "" })
              }
            />
            Newly added
          </label>
          {p.facetError ? (
            <p className="facet-status">
              Some filter options couldn’t load.{" "}
              <button onClick={p.retryFacets}>Retry options</button>
            </p>
          ) : !p.facets ? (
            <p className="facet-status" role="status">
              Loading filter options…
            </p>
          ) : null}
        </div>
        <footer>
          <button
            onClick={() =>
              setDraft({ ...draft, city: "", industry: "", added: "" })
            }
          >
            Clear filters
          </button>
          <button onClick={close}>Cancel</button>
          <button
            className="apply"
            onClick={() => {
              p.onChange({
                ...draft,
                query: p.filters.query,
                sort: p.filters.sort,
              });
              close();
            }}
          >
            Apply filters <ArrowRight size={16} />
          </button>
        </footer>
      </dialog>
    </div>
  );
}
