import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Search,
  SlidersHorizontal,
  X,
  AlertCircle,
} from "lucide-react";
import {
  catalogueEnabled,
  catalogueJobs,
  type PublicJobPage,
} from "../services/publicCatalogueClient.js";
import { EMPTY_JOB_FILTERS, type JobFilters } from "../services/discovery.js";
import {
  jobsLocation,
  jobsLinkLocation,
  jobsQueryKey,
  jobsPageCache,
  pageWindow,
  readJobsLocation,
  toggleJobsQuickFilter,
  reliableJobsTotal,
  usableJobsResponse,
} from "../services/jobsPageState.js";
import {
  CITY_SUGGESTIONS,
  locationSuggestions,
} from "../services/directoryPolicy.js";
import { ROLE_TITLES } from "../services/careerCatalog.js";
import { loadCompanySearchNames } from "../services/searchCatalog.js";
import { jobPath } from "../services/jobUrls.js";
import type { Opportunity } from "../services/candidateWorkspace.js";
import { CompanyLogo } from "./CompanyLogo.js";
import { SearchAutocomplete } from "./SearchAutocomplete.js";
import "./jobsPage.css";
const initial = () => readJobsLocation(window.location.search);
const stamp = (value: string | null) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : null;
export function JobsPage() {
  const [state, setState] = useState(initial),
    [data, setData] = useState<PublicJobPage | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [unavailable, setUnavailable] = useState(false),
    [revision, retry] = useState(0);
  const [draft, setDraft] = useState<JobFilters>(state.filters),
    [open, setOpen] = useState(false),
    [compact, setCompact] = useState(
      () => matchMedia("(max-width:600px)").matches,
    ),
    [companies, setCompanies] = useState<string[]>([]),
    [narrow, setNarrow] = useState(
      () => matchMedia("(max-width:900px)").matches,
    );
  const refreshFirst = useRef(false);
  const responseIdentity = useRef("");
  const dialog = useRef<HTMLDialogElement>(null),
    opener = useRef<HTMLButtonElement>(null),
    restoring = useRef(false),
    pendingScroll = useRef<number | null>(null),
    suggestionFlight = useRef(false);
  const { filters, page } = state,
    key = jobsQueryKey(filters);
  useEffect(() => {
    const media = matchMedia("(max-width:600px)");
    const sync = () => setCompact(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const media = matchMedia("(max-width:900px)");
    const sync = () => {
      setNarrow(media.matches);
      if (!media.matches) setOpen(false);
    };
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const restore = () => {
      restoring.current = true;
      pendingScroll.current = history.state?.jobsScroll ?? null;
      setState(initial());
    };
    addEventListener("popstate", restore);
    return () => removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    let active = true;
    const follow = (event: MouseEvent) => {
      if (
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.hasAttribute("download") ||
        (anchor.target && anchor.target !== "_self")
      )
        return;
      const href = anchor.href,
        next = jobsLinkLocation(href, location.origin);
      if (!next) return;
      queueMicrotask(() => {
        if (!active || location.href !== href) return;
        restoring.current = false;
        pendingScroll.current = 0;
        setState((current) =>
          jobsLocation(current.filters, current.page) ===
          jobsLocation(next.filters, next.page)
            ? current
            : next,
        );
        setDraft(next.filters);
        retry(0);
      });
    };
    document.addEventListener("click", follow);
    return () => {
      active = false;
      document.removeEventListener("click", follow);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError("");
    setUnavailable(false);
    setData(null);
    const timer = setTimeout(
      () => {
        const url = jobsLocation(filters, page);
        if (!restoring.current && location.pathname + location.search !== url) {
          history.replaceState(
            { ...history.state, jobsScroll: scrollY },
            "",
            location.href,
          );
          history.pushState({}, "", url);
        }
        restoring.current = false;
        const cursor = jobsPageCache.cursor(key, page);
        if (page > 1 && cursor === undefined) {
          setUnavailable(true);
          setLoading(false);
          return;
        }
        const refresh = (refreshFirst.current && page === 1) || revision > 0;
        const cached =
          revision === 0 && !refresh ? jobsPageCache.get(key, page) : null;
        const request = cached
          ? Promise.resolve(cached)
          : catalogueEnabled
            ? catalogueJobs(filters, cursor ?? null, controller.signal, refresh)
            : Promise.reject(Error("CATALOGUE_UNAVAILABLE"));
        request
          .then((value) => {
            if (!active) return;
            if (!usableJobsResponse(value)) {
              refreshFirst.current = true;
              throw Error("CATALOGUE_UNAVAILABLE");
            }
            if (!cached) jobsPageCache.put(key, page, value);
            if (refresh) refreshFirst.current = false;
            responseIdentity.current = key + ":" + page;
            setData(value);
            if (pendingScroll.current !== null) {
              const y = pendingScroll.current;
              pendingScroll.current = null;
              requestAnimationFrame(() => {
                if (active) scrollTo({ top: y, behavior: "instant" });
              });
            }
          })
          .catch((reason: unknown) => {
            if (!active) return;
            if (
              reason instanceof Error &&
              reason.message === "CATALOGUE_CURSOR_EXPIRED"
            ) {
              jobsPageCache.clear(key);
              refreshFirst.current = true;
              setUnavailable(true);
            } else setError("We couldn't load jobs. Try again.");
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
  useEffect(() => {
    const sheet = dialog.current;
    if (!open) {
      if (sheet?.open) sheet.close();
      return;
    }
    sheet?.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      sheet?.close();
      document.body.style.overflow = before;
      opener.current?.focus();
    };
  }, [open]);
  const commit = (next: JobFilters) => {
    setState({ filters: next, page: 1 });
    setDraft(next);
    retry(0);
  };
  const change = (k: keyof JobFilters, v: string) =>
    commit({
      ...filters,
      [k]: v,
      ...(k === "company" ? { companyId: "" } : {}),
    });
  const clear = () => commit({ ...EMPTY_JOB_FILTERS });
  const loadSuggestions = () => {
    if (suggestionFlight.current) return;
    suggestionFlight.current = true;
    void loadCompanySearchNames()
      .then(setCompanies)
      .catch(() => {
        suggestionFlight.current = false;
      });
  };
  const choices = useMemo(
    () => [
      ...[
        ...new Set([
          ...(data?.rows ?? []).map((job) => job.company_name),
          ...companies,
        ]),
      ].map((value) => ({ value, kind: "Company" })),
      ...[
        ...new Set([
          ...(data?.rows ?? []).map((job) => job.title),
          ...ROLE_TITLES,
        ]),
      ].map((value) => ({ value, kind: "Role" })),
      ...locationSuggestions([
        ...CITY_SUGGESTIONS,
        ...(data?.rows ?? []).map((job) => job.location ?? ""),
      ])
        .filter((value) => value !== "Remote")
        .map((value) => ({ value, kind: "Location" })),
    ],
    [data, companies],
  );
  const submitSearch = () => {
    if (error) retry((n) => n + 1);
  };
  const showFilters = () => {
    if (narrow) {
      setDraft({ ...filters });
      setOpen(true);
    } else
      document
        .querySelector<HTMLInputElement>("#jobs-sidebar input")
        ?.focus({ preventScroll: true });
  };
  const apply = () => {
    commit({ ...draft });
    setOpen(false);
  };
  const selected = Object.entries(filters).filter(
    ([k, v]) =>
      k !== "sort" && Boolean(v) && (k !== "companyId" || !filters.company),
  );
  const label = (k: string, v: string) =>
    k === "posted"
      ? ({ "1": "Last 24 hours", "7": "Last 7 days", "30": "Last 30 days" }[
          v
        ] ?? v)
      : k === "experience"
        ? v === "freshers"
          ? "Accepts freshers"
          : "Internships"
        : k === "companyId"
          ? "Selected company"
          : v;
  const fields = (
    <>
      <fieldset>
        <legend>Date posted</legend>
        <div className="date-options">
          {[
            ["", "Any time"],
            ["1", "Last 24 hours"],
            ["7", "Last 7 days"],
            ["30", "Last 30 days"],
          ].map(([value, text]) => (
            <label key={value}>
              <input
                type="radio"
                name={open ? "posted-sheet" : "posted-sidebar"}
                checked={draft.posted === value}
                onChange={() => setDraft({ ...draft, posted: value! })}
              />
              <span>{text}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="filter-field">
        Company
        <SearchAutocomplete
          label="Company"
          maxLength={160}
          value={draft.company}
          onChange={(v) => setDraft({ ...draft, company: v, companyId: "" })}
          onFocus={loadSuggestions}
          choices={choices.filter((c) => c.kind === "Company")}
          placeholder="Company name"
        />
      </label>
      <label className="filter-field">
        Workplace
        <select
          value={draft.workMode}
          onChange={(e) => setDraft({ ...draft, workMode: e.target.value })}
        >
          <option value="">Any workplace</option>
          {["Remote", "Hybrid", "Onsite"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label className="filter-field">
        Location
        <input
          value={draft.location}
          placeholder="City, region or country"
          onChange={(e) => setDraft({ ...draft, location: e.target.value })}
          maxLength={160}
        />
      </label>
      <label className="filter-field">
        Freshers or internships
        <select
          value={draft.experience}
          onChange={(e) => setDraft({ ...draft, experience: e.target.value })}
        >
          <option value="">Any opportunity</option>
          <option value="freshers">Accepts freshers</option>
          <option value="internship">Internships</option>
        </select>
      </label>
    </>
  );
  const go = (n: number) => {
    if (n === page) return;
    setLoading(true);
    const target = document.querySelector(".job-results");
    if (target)
      pendingScroll.current = Math.max(
        0,
        target.getBoundingClientRect().top + scrollY - 80,
      );
    history.replaceState(
      { ...history.state, jobsScroll: scrollY },
      "",
      location.href,
    );
    setState({ ...state, page: n });
    retry(0);
  };
  const pages = pageWindow(jobsPageCache.reachable(key), page, compact);
  const noResults =
    !loading &&
    !error &&
    !unavailable &&
    data?.rows.length === 0 &&
    data.total === 0 &&
    !data.nextCursor;
  const ended =
    !loading &&
    !error &&
    !unavailable &&
    data &&
    data.rows.length > 0 &&
    !data.nextCursor;
  const resultTotal =
    !loading &&
    !error &&
    !unavailable &&
    responseIdentity.current === key + ":" + page
      ? reliableJobsTotal(data)
      : null;
  return (
    <div className="jobs-review jobs-page">
      <header className="jobs-intro">
        <div>
          <h1>
            Your next move <em>is on the radar.</em>
          </h1>
          <p>
            Discover open roles, explore new companies and find opportunities
            directly from the source.
          </p>
        </div>
      </header>
      <div className="jobs-search-zone">
        <form
          className="search-row combined-search"
          role="search"
          aria-label="Search opportunities"
          onSubmit={(event) => {
            event.preventDefault();
            submitSearch();
          }}
        >
          <Search size={20} aria-hidden="true" />
          <SearchAutocomplete
            id="jobs-query"
            label="Role, company or city"
            placeholder="Role, company or city"
            maxLength={160}
            value={filters.query}
            onChange={(value) => change("query", value)}
            choices={choices}
            onFocus={loadSuggestions}
            recentKey="careerradar.recent.jobs"
            onSearch={submitSearch}
            showSubmitButton={false}
          />
          <button
            type="submit"
            className="search-button"
            aria-label="Search jobs"
          >
            <ArrowRight size={20} aria-hidden="true" />
          </button>
        </form>
        <div className="jobs-quick-actions" aria-label="Quick job filters">
          <button
            ref={opener}
            type="button"
            className="open-filters"
            aria-label="Filters"
            aria-haspopup={narrow ? "dialog" : undefined}
            aria-expanded={narrow ? open : undefined}
            aria-controls={narrow ? "jobs-filter-dialog" : "jobs-sidebar"}
            onClick={showFilters}
          >
            <SlidersHorizontal size={17} aria-hidden="true" />
            Filters
          </button>
          <button
            type="button"
            aria-pressed={filters.workMode === "Remote"}
            onClick={() => commit(toggleJobsQuickFilter(filters, "remote"))}
          >
            Remote
          </button>
          <button
            type="button"
            aria-pressed={filters.posted === "1"}
            onClick={() => commit(toggleJobsQuickFilter(filters, "day"))}
          >
            Last 24h
          </button>
        </div>
      </div>
      <div className="jobs-layout">
        <aside
          id="jobs-sidebar"
          className="review-sidebar"
          aria-label="Job filters"
        >
          <div className="filter-heading">
            <h2>Filters</h2>
            <button
              onClick={() =>
                setDraft({
                  ...EMPTY_JOB_FILTERS,
                  query: filters.query,
                  sort: filters.sort,
                })
              }
            >
              Clear
            </button>
          </div>
          {!open && fields}
          <button className="apply" onClick={apply}>
            Apply filters
            <ArrowRight size={16} />
          </button>
        </aside>
        <section
          className="job-results"
          aria-labelledby="result-heading"
          aria-busy={loading}
        >
          <div className="result-tools">
            <div>
              <h2 id="result-heading">Opportunities</h2>
              <p
                className="jobs-result-summary"
                aria-live="polite"
                aria-atomic="true"
              >
                {resultTotal !== null
                  ? `${resultTotal.toLocaleString()} ${resultTotal === 1 ? "opportunity" : "opportunities"}`
                  : "\u00a0"}
              </p>
            </div>
            <label className="sort-control">
              <span>Sort by</span>
              <select
                aria-label="Sort jobs"
                value={filters.sort}
                onChange={(e) => change("sort", e.target.value)}
              >
                <option value="checked">Recently checked</option>
                <option value="posted">Newest posted</option>
                <option value="company">Company name</option>
              </select>
            </label>
          </div>
          {selected.length > 0 ? (
            <div className="active-chips" aria-label="Active filters">
              {selected.map(([k, v]) => (
                <button
                  key={k}
                  aria-label={"Remove " + label(k, v)}
                  onClick={() => change(k as keyof JobFilters, "")}
                >
                  {label(k, v)}
                  <X size={14} />
                </button>
              ))}
              <button className="clear-all" onClick={clear}>
                Clear all
              </button>
            </div>
          ) : null}
          {loading ? (
            <div className="card-stack" role="status" aria-label="Loading jobs">
              {[0, 1, 2].map((i) => (
                <div className="job-skeleton" key={i}>
                  <span className="skeleton-square" />
                  <span className="skeleton-title" />
                  <span className="skeleton-copy" />
                  <span className="skeleton-detail" />
                  <p>Loading opportunities…</p>
                </div>
              ))}
            </div>
          ) : unavailable ? (
            <div className="result-state">
              <h3>This page is no longer available.</h3>
              <p>Return to the first page to continue your search.</p>
              <button onClick={() => go(1)}>
                Return to first page
                <ArrowRight size={16} />
              </button>
            </div>
          ) : error ? (
            <div className="result-state request-error" role="alert">
              <AlertCircle size={26} />
              <h3>We couldn't load jobs.</h3>
              <p>Try again. Your search and filters are kept.</p>
              <button onClick={() => retry((n) => n + 1)}>
                Try again
                <ArrowRight size={16} />
              </button>
            </div>
          ) : data?.searchNotice ? (
            <div className="result-state">
              <h3>Refine your search.</h3>
              <p>{data.searchNotice}</p>
              <button onClick={clear}>
                Clear search and filters
                <ArrowRight size={16} />
              </button>
            </div>
          ) : noResults ? (
            <div className="result-state">
              <img src="/hero/mMark.webp" width={90} height={100} alt="" />
              <h3>No matching jobs found.</h3>
              <p>
                {data?.searchNotice || "Try adjusting your search or filters."}
              </p>
              <button onClick={clear}>
                Clear search and filters
                <ArrowRight size={16} />
              </button>
            </div>
          ) : data?.rows.length === 0 ? (
            <div className="result-state">
              <h3>No roles on this page.</h3>
              <p>Try another page or adjust your search.</p>
              <button onClick={() => (page > 1 ? go(1) : retry((n) => n + 1))}>
                {page > 1 ? "Return to first page" : "Try again"}
                <ArrowRight size={16} />
              </button>
            </div>
          ) : (
            <div className="card-stack">
              {data?.rows.map((job) => (
                <JobsCard key={job.id} job={job} />
              ))}
            </div>
          )}
          {ended ? (
            <div className="end-state">
              <img
                loading="lazy"
                src="/hero/mGlide.webp"
                width={66}
                height={60}
                alt=""
              />
              <div>
                <h3>You're at the end of available results.</h3>
                <p>Adjust your search or filters to explore more.</p>
              </div>
            </div>
          ) : null}
          {!error &&
          !unavailable &&
          !data?.searchNotice &&
          (data || loading) ? (
            <nav className="number-pages" aria-label="Job result pages">
              <button
                aria-label="Previous page"
                disabled={
                  loading ||
                  page === 1 ||
                  !jobsPageCache.reachable(key).includes(page - 1)
                }
                onClick={() => go(page - 1)}
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>
              {pages.map((n, i) =>
                n === "…" ? (
                  <span
                    className="ellipsis"
                    key={"ellipsis" + i}
                    aria-hidden="true"
                  >
                    …
                  </span>
                ) : (
                  <button
                    key={n}
                    aria-label={"Page " + n}
                    aria-current={n === page ? "page" : undefined}
                    disabled={loading}
                    onClick={() => go(n)}
                  >
                    {n}
                  </button>
                ),
              )}
              <button
                aria-label="Next page"
                disabled={
                  loading ||
                  !data?.nextCursor ||
                  !jobsPageCache.reachable(key).includes(page + 1)
                }
                onClick={() => go(page + 1)}
              >
                <span>Next</span>
                <ChevronRight size={16} />
              </button>
            </nav>
          ) : null}
        </section>
      </div>
      <dialog
        ref={dialog}
        id="jobs-filter-dialog"
        className="filter-sheet"
        aria-labelledby="jobs-filter-heading"
        onCancel={(e) => {
          e.preventDefault();
          setOpen(false);
        }}
        onClick={(e) => {
          if (e.target === dialog.current) {
            const r = dialog.current.getBoundingClientRect();
            if (
              e.clientY < r.top ||
              e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY > r.bottom
            )
              setOpen(false);
          }
        }}
      >
        <div className="sheet-top">
          <h2 id="jobs-filter-heading">Filters</h2>
          <button
            autoFocus
            aria-label="Close filters"
            onClick={() => setOpen(false)}
          >
            <X size={20} />
          </button>
        </div>
        <div className="sheet-content">{open && fields}</div>
        <div className="sheet-actions">
          <button
            onClick={() =>
              setDraft({
                ...EMPTY_JOB_FILTERS,
                query: filters.query,
                sort: filters.sort,
              })
            }
          >
            Clear filters
          </button>
          <button className="apply" onClick={apply}>
            Apply filters
            <ArrowRight size={16} />
          </button>
        </div>
      </dialog>
    </div>
  );
}
export function JobsCard({ job }: { job: Opportunity }) {
  const posted = stamp(job.published_at),
    checked = stamp(job.last_checked_at);
  const tags = [job.work_mode, job.employment_type, job.salary].filter(
    (s): s is string => Boolean(s?.trim()),
  );
  return (
    <article className="review-job">
      <div className="review-card-head">
        <CompanyLogo
          name={job.company_name}
          companyId={job.company_id}
          logoUrl={job.company_logo_url}
        />
        <div>
          <h3>{job.title}</h3>
          <p>{job.company_name}</p>
        </div>
      </div>
      {job.location ? (
        <p className="card-location">
          <MapPin size={15} aria-hidden="true" />
          {job.location}
        </p>
      ) : null}
      {tags.length ? (
        <div className="fact-tags">
          {[...new Set(tags)].map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
      ) : null}
      <div className="review-card-bottom">
        <p>
          {posted ? <span>Posted {posted}</span> : null}
          {checked ? <span>Checked {checked}</span> : null}
        </p>
        <a href={jobPath(job)}>
          View role
          <ArrowRight size={16} />
        </a>
      </div>
    </article>
  );
}
