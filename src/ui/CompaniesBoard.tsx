import {
  ArrowRight,
  ChevronDown,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { companyProfilePath } from "../services/companyProfileUrls.js";
import { locationSuggestions } from "../services/directoryPolicy.js";
import type { LocalCompanyRecord } from "../services/localCompanyRepository.js";
import { loadCompanySearchNames } from "../services/searchCatalog.js";
import "./companiesBoard.css";
import { CompanyLogo } from "./CompanyLogo.js";
import { CompanyCardsSkeleton } from "./CompanySkeletons.js";
import "./jobsBoard.css";
import { SearchAutocomplete } from "./SearchAutocomplete.js";
import { SearchFeedback, SearchMatch } from "./SearchFeedback.js";
type Props = {
  server?:
    | {
        countsReady?: boolean;
        hasMore?: boolean;
        total: number;
        all: number;
        added: number;
        locations: string[];
        onSort: (v: string) => void;
        sort?: string;
      }
    | undefined;
  rows: LocalCompanyRecord[];
  visible: LocalCompanyRecord[];
  query: string;
  city: string;
  industry: string;
  industries: string[];
  addedOnly: boolean;
  loading: boolean;
  error: string;
  limit: number;
  setQuery: (v: string) => void;
  setCity: (v: string) => void;
  setIndustry: (v: string) => void;
  setAddedOnly: (v: boolean) => void;
  more: () => void;
  retry: () => void;
};
export function CompaniesBoard(p: Props) {
  const [mobile, setMobile] = useState(
      () => matchMedia("(max-width:900px)").matches,
    ),
    [open, setOpen] = useState(false),
    [sort, setSort] = useState(p.server?.sort ?? "recent");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const media = matchMedia("(max-width:900px)");
    const change = () => {
      setMobile(media.matches);
      setOpen(false);
    };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    const node = dialog.current;
    if (!mobile || !open) {
      if (node?.open) node.close();
      return;
    }
    node?.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      if (node?.open) node.close();
      document.body.style.overflow = previous;
    };
  }, [mobile, open]);
  useEffect(() => {
    if (p.server?.sort) setSort(p.server.sort);
  }, [p.server?.sort]);
  const reset = () => {
    p.setQuery("");
    p.setCity("");
    p.setIndustry("");
    p.setAddedOnly(false);
  };
  const [companyNames, setCompanyNames] = useState<string[]>([]);
  const loadSuggestions = () => {
    if (!companyNames.length)
      void loadCompanySearchNames()
        .then(setCompanyNames)
        .catch(() => {});
  };
  const locations = locationSuggestions(
    p.server?.locations ??
      p.rows.flatMap((row) =>
        row.cityAssociations
          .flatMap((place) => [place.city, place.datasetCity])
          .filter((value): value is string => Boolean(value)),
      ),
  );
  const searchChoices = [
    ...companyNames.map((value) => ({ value, kind: "Company" })),
    ...p.rows.map((row) => ({ value: row.name, kind: "Company" })),
    ...locations.map((value) => ({ value, kind: "Location" })),
    ...p.industries.map((value) => ({ value, kind: "Industry" })),
  ];
  const addedCount =
    p.server?.added ?? p.rows.filter((row) => row.addedAt).length;
  const total = p.server?.total ?? p.visible.length,
    all = p.server?.all ?? p.rows.length;
  const filtered = [...p.visible].sort((a, b) =>
    sort === "name"
      ? a.name.localeCompare(b.name)
      : (b.addedAt ?? "").localeCompare(a.addedAt ?? "") ||
        a.name.localeCompare(b.name),
  );
  const submitCompanySearch = (value: string) => {
    if (value !== p.query) p.setQuery(value);
    else if (p.error) p.retry();
    setOpen(false);
    requestAnimationFrame(() =>
      document
        .querySelector(".sf-companies-board .sf-board-results")
        ?.scrollIntoView({ block: "start", behavior: "auto" }),
    );
  };
  const search = (id: string) => (
    <div className="sf-board-search">
      <label htmlFor={id}>Search companies</label>
      <div>
        <Search size={16} />
        <SearchAutocomplete
          maxLength={160}
          suggestionsMaxWidth={1024}
          recentKey="careerradar.recent.companies"
          onFocus={loadSuggestions}
          id={id}
          label="Search companies"
          onSearch={submitCompanySearch}
          searching={p.loading && Boolean(p.query.trim())}
          placeholder="e.g. Razorpay, fintech"
          value={p.query}
          onChange={p.setQuery}
          choices={searchChoices}
        />
      </div>
    </div>
  );
  const activeFilters = [
    p.query,
    p.city,
    p.industry,
    p.addedOnly ? "Newly added" : "",
  ].filter(Boolean);
  const panel = (
    <>
      <div className="sf-board-filter-heading">
        <h2 id="company-filters-title">Filters</h2>
        <button className="cr-text-button sf-board-reset" onClick={reset}>
          Reset
        </button>
        {mobile ? (
          <button
            autoFocus
            className="cr-icon-button"
            aria-label="Close company filters"
            onClick={() => setOpen(false)}
          >
            <X size={20} />
          </button>
        ) : null}
      </div>
      <div className="sf-sheet-body">
        {!mobile ? search("company-query") : null}
        <div className="sf-board-filters">
          <section className="sf-board-posted">
            <h3>Company list</h3>
            <div className="sf-date-grid">
              <button
                aria-pressed={!p.addedOnly}
                onClick={() => p.setAddedOnly(false)}
              >
                <span>All companies</span>
                <small>
                  {p.loading || p.error || p.server?.countsReady === false
                    ? "—"
                    : all.toLocaleString()}
                </small>
              </button>
              <button
                aria-pressed={p.addedOnly}
                onClick={() => p.setAddedOnly(true)}
              >
                <span>Newly added</span>
                <small>
                  {p.loading || p.error || p.server?.countsReady === false
                    ? "—"
                    : addedCount.toLocaleString()}
                </small>
              </button>
            </div>
          </section>
          <details>
            <summary data-active={Boolean(p.city)}>
              Location
              <span>
                {p.city || "Any"}
                <ChevronDown size={14} />
              </span>
            </summary>
            <div className="sf-board-filter-body">
              <label className="cr-field">
                <SearchAutocomplete
                  maxLength={160}
                  suggestionsMaxWidth={1024}
                  label="Company city"
                  placeholder="Any city"
                  value={p.city}
                  onChange={p.setCity}
                  choices={locations.map((value) => ({
                    value,
                    kind: "Location",
                  }))}
                />
              </label>
            </div>
          </details>
          <details>
            <summary data-active={Boolean(p.industry)}>
              Industry
              <span>
                {p.industry || "Any"}
                <ChevronDown size={14} />
              </span>
            </summary>
            <div className="sf-board-filter-body">
              <label className="cr-field">
                <select
                  aria-label="Company industry"
                  value={p.industry}
                  onChange={(event) => p.setIndustry(event.target.value)}
                >
                  <option value="">All industries</option>
                  {p.industries.map((industry) => (
                    <option key={industry}>{industry}</option>
                  ))}
                </select>
              </label>
            </div>
          </details>
          <p className="sf-board-filter-note">
            Company research is separate from live jobs. A listed company is not
            necessarily hiring.
          </p>
        </div>
      </div>
      {mobile ? (
        <footer className="sf-sheet-footer">
          <button
            className="auth-primary"
            aria-busy={p.loading}
            onClick={() => setOpen(false)}
          >
            {p.error || p.loading ? (
              "View results"
            ) : (
              <>
                Show {p.loading ? "matching" : total.toLocaleString()}{" "}
                {!p.loading && total === 1 ? "company" : "companies"}
              </>
            )}
            <ArrowRight size={16} />
          </button>
        </footer>
      ) : null}
    </>
  );
  return (
    <div className="sf-board sf-companies-board">
      {mobile ? (
        <>
          <dialog
            className="sf-board-filter-dialog"
            ref={dialog}
            aria-labelledby="company-filters-title"
            onCancel={(event) => {
              event.preventDefault();
              setOpen(false);
            }}
          >
            {panel}
          </dialog>
          <button
            className="sf-floating-filters"
            aria-label="Company filters"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-description={
              activeFilters.length
                ? `${activeFilters.length} active filters`
                : "No active filters"
            }
            onClick={() => setOpen(true)}
          >
            <SlidersHorizontal size={17} />
            Filters
            {activeFilters.length ? (
              <span className="sf-company-filter-count">
                {activeFilters.length}
              </span>
            ) : null}
          </button>
        </>
      ) : (
        <aside className="sf-board-sidebar" aria-label="Company filters">
          {panel}
        </aside>
      )}
      <div className="sf-board-content">
        <section className="sf-board-intro">
          <div>
            <p className="sf-board-eyebrow">CareerRadar · Companies</p>
            <h1>Discover companies.</h1>
            <p>Explore employers and find their current openings.</p>
          </div>
        </section>
        {mobile ? (
          <div className="sf-company-mobile-search">
            {search("company-query-mobile")}
          </div>
        ) : null}
        {activeFilters.length ? (
          <div
            className="sf-company-active-filters"
            aria-label="Active company filters"
          >
            {p.query ? (
              <button
                aria-label={"Remove Search: " + p.query}
                onClick={() => p.setQuery("")}
              >
                Search: {p.query}
                <X size={13} aria-hidden="true" />
              </button>
            ) : null}
            {p.city ? (
              <button
                aria-label={"Remove Location: " + p.city}
                onClick={() => p.setCity("")}
              >
                {p.city}
                <X size={13} />
                <span className="visually-hidden">Remove location filter</span>
              </button>
            ) : null}
            {p.industry ? (
              <button
                aria-label={"Remove Industry: " + p.industry}
                onClick={() => p.setIndustry("")}
              >
                {p.industry}
                <X size={13} />
                <span className="visually-hidden">Remove industry filter</span>
              </button>
            ) : null}
            {p.addedOnly ? (
              <button
                aria-label="Remove Newly added filter"
                onClick={() => p.setAddedOnly(false)}
              >
                Newly added
                <X size={13} />
              </button>
            ) : null}
            <button onClick={reset}>Clear all</button>
          </div>
        ) : null}
        <section className="sf-board-results" aria-label="Company results">
          <div className="sf-board-results-heading">
            <h2>Explore companies</h2>
            <div className="sf-board-tools">
              <label className="sf-sort">
                <span>Sort by</span>
                <select
                  aria-label="Sort companies"
                  value={sort}
                  onChange={(event) => {
                    setSort(event.target.value);
                    p.server?.onSort(event.target.value);
                  }}
                >
                  <option value="recent">
                    {mobile ? "Last added" : "Recently added"}
                  </option>
                  <option value="name">
                    {mobile ? "Company" : "Company name"}
                  </option>
                </select>
              </label>
            </div>
          </div>
          <SearchFeedback
            query={p.query}
            count={total}
            loading={p.loading}
            error={p.error}
            filtered={activeFilters.length > 0}
            kind="companies"
          />
          {p.loading && p.rows.length === 0 ? (
            <CompanyCardsSkeleton />
          ) : p.error ? (
            <div className="sf-board-empty">
              <p className="cr-error" role="alert">
                {p.error}
              </p>
              <button className="auth-secondary" onClick={p.retry}>
                Try again
              </button>
            </div>
          ) : filtered.length ? (
            <>
              <div className="sf-board-cards">
                {filtered.slice(0, p.limit).map((company) => (
                  <article
                    className="sf-board-job sf-company-board-card"
                    key={company.id}
                  >
                    <div className="sf-board-job-header">
                      <CompanyLogo
                        name={company.name}
                        companyId={company.id}
                        logoUrl={company.logoUrl}
                      />
                      <div>
                        <h3>
                          <a href={companyProfilePath(company)}>
                            <SearchMatch text={company.name} query={p.query} />
                          </a>
                        </h3>
                        {company.industry ? (
                          <p>
                            <SearchMatch
                              text={company.industry}
                              query={p.query}
                            />
                          </p>
                        ) : null}
                      </div>
                    </div>
                    {companyLocation(company) ? (
                      <p className="sf-company-board-location">
                        <SearchMatch
                          text={companyLocation(company)}
                          query={p.query}
                        />
                      </p>
                    ) : null}
                    <footer>
                      <a href={companyProfilePath(company)}>
                        View company
                        <ArrowRight size={14} />
                      </a>
                    </footer>
                  </article>
                ))}
              </div>
              {(
                p.server
                  ? total > p.rows.length && p.server.hasMore !== false
                  : filtered.length > p.limit
              ) ? (
                <button
                  className="auth-secondary sf-load-more"
                  onClick={p.more}
                >
                  Show more companies
                </button>
              ) : null}
            </>
          ) : (
            <div className="sf-board-empty">
              <h3>No companies match.</h3>
              <p>
                Try a broader company name, choose another location or industry,
                or clear the filters.
              </p>
              <button className="auth-secondary" onClick={reset}>
                Reset filters
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function companyLocation(company: LocalCompanyRecord) {
  return (
    [
      ...new Set(
        company.cityAssociations
          .map((item) => item.datasetCity || item.city)
          .filter(
            (value) => value && !["Unknown", "Unspecified"].includes(value),
          ),
      ),
    ]
      .slice(0, 3)
      .join(" · ") ||
    [company.city, company.country]
      .filter((value) => value && !["Unknown", "Unspecified"].includes(value))
      .join(", ")
  );
}
