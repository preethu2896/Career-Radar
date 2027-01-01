import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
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
import { ProductNavigation } from "../../src/ui/SiteHeader.js";
import { PublicFooter } from "../../src/ui/PublicFooter.js";
import { CompanyLogo } from "../../src/ui/CompanyLogo.js";
import { SearchAutocomplete } from "../../src/ui/SearchAutocomplete.js";
import { normalizeSearchText } from "../../src/services/directoryPolicy.js";
import { companies, type PreviewCompany } from "./fixtures.js";
import "./preview.css";
const params = new URLSearchParams(location.search);
const startMode = params.get("state") || "default";
type Filters = { city: string; industry: string; added: boolean };
const clear: Filters = { city: "", industry: "", added: false };
function App() {
  const [mode, setMode] = useState(startMode),
    [signed, setSigned] = useState(params.get("account") === "signed-in"),
    [query, setQuery] = useState(params.get("q") || ""),
    [committed, setCommitted] = useState(query),
    [sort, setSort] = useState("recent"),
    [filters, setFilters] = useState<Filters>(clear),
    [draft, setDraft] = useState<Filters>(clear),
    [open, setOpen] = useState(false),
    [page, setPage] = useState(1),
    [known, setKnown] = useState(1),
    [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    revision = useRef(0);
  const headingMode = params.get("view") === "headings";
  useEffect(() => {
    const timer = setTimeout(() => {
      setCommitted(query);
      setPage(1);
      setKnown(1);
    }, 400);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    if (open) {
      dialog.current?.showModal();
      document.body.style.overflow = "hidden";
    } else {
      dialog.current?.close();
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);
  useEffect(() => {
    if (mode === "loading") return;
    const p = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries({
      q: committed,
      city: filters.city,
      industry: filters.industry,
      added: filters.added ? "1" : "",
      page: page > 1 ? String(page) : "",
      sort: sort === "recent" ? "" : sort,
    }))
      v ? p.set(k, v) : p.delete(k);
    history.replaceState({}, "", location.pathname + "?" + p);
  }, [committed, filters, page, sort]);
  const close = () => {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus());
  };
  const apply = () => {
    setFilters(draft);
    setPage(1);
    setKnown(1);
    close();
  };
  const reset = () => {
    setQuery("");
    setCommitted("");
    setFilters(clear);
    setPage(1);
    setKnown(1);
  };
  const retry = () => {
    setMode("loading");
    const id = ++revision.current;
    setTimeout(() => {
      if (id === revision.current) setMode("default");
    }, 500);
  };
  let results = companies.filter(
    (c) =>
      (!committed ||
        normalizeSearchText(c.name + " " + (c.industry || "")).includes(
          normalizeSearchText(committed),
        )) &&
      (!filters.city || c.location === filters.city) &&
      (!filters.industry || c.industry === filters.industry) &&
      (!filters.added || c.added),
  );
  if (sort === "name")
    results = [...results].sort((a, b) => a.name.localeCompare(b.name));
  const visible = results.slice((page - 1) * 24, page * 24),
    empty = mode === "empty" || (!results.length && mode === "default"),
    error = mode === "error",
    loading = mode === "loading";
  const chips = [
    filters.city && ["city", filters.city],
    filters.industry && ["industry", filters.industry],
    filters.added && ["added", "Newly added"],
  ].filter(Boolean) as string[][];
  const card = (c: PreviewCompany) => (
    <article className="company-card" key={c.id}>
      <div className="company-card-top">
        <CompanyLogo name={c.name} logoUrl={c.logoUrl} />
        <div>
          <h2>{c.name}</h2>
          {c.industry ? <p className="industry">{c.industry}</p> : null}
        </div>
      </div>
      {c.description ? (
        <p className="company-description">{c.description}</p>
      ) : null}
      <div className="company-card-bottom">
        {c.location ? (
          <p className="company-location">
            <MapPin size={14} aria-hidden="true" />
            {c.location}
          </p>
        ) : null}
        {typeof c.liveJobCount === "number" ? (
          <span className="role-count">{c.liveJobCount} open roles</span>
        ) : null}
      </div>
      <button
        className="view-company"
        onClick={() =>
          setNotice(
            "This card uses a controlled placeholder. Individual Company Profile design is reserved for F8.",
          )
        }
      >
        View company <ArrowRight size={16} aria-hidden="true" />
      </button>
    </article>
  );
  return (
    <>
      <details className="review-tools">
        <summary>F7 review · Controlled fixtures</summary>
        <div className="review-bar">
          <a href="../">F7 review gallery</a>
          <span>Isolated preview · Controlled fixtures · No live requests</span>
          <label>
            State{" "}
            <select
              aria-label="Preview state"
              value={mode}
              onChange={(e) => {
                setMode(e.target.value);
                setNotice("");
              }}
            >
              {["default", "loading", "empty", "error", "missing", "long"].map(
                (v) => (
                  <option key={v}>{v}</option>
                ),
              )}
            </select>
          </label>
          <button aria-pressed={signed} onClick={() => setSigned(!signed)}>
            {signed ? "Signed-in preview" : "Guest preview"}
          </button>
          <a href="?view=headings">Jobs heading options</a>
        </div>
      </details>
      <div
        className="f7-shell cr-site-shell"
        onClickCapture={(e) => {
          const a = (e.target as Element).closest("a");
          if (a?.getAttribute("href")?.startsWith("/")) {
            e.preventDefault();
            setNotice(
              "Existing production destination: " +
                a.getAttribute("href") +
                ". Navigation is contained within this isolated review.",
            );
          }
        }}
      >
        <ProductNavigation
          path="/companies"
          account={{
            snapshot: null,
            userId: signed ? "controlled-preview-user" : null,
            loading: false,
            error: "",
            retry: () => {},
          }}
          onSignOut={() => {
            setSigned(false);
            setNotice(
              "Preview signed-out presentation. No real authentication request was made.",
            );
          }}
        />
        {headingMode ? (
          <main className="heading-review">
            <p className="review-note">
              Isolated mobile typography alternatives. Wording is unchanged;
              desktop and production Jobs are untouched.
            </p>
            <h1>Jobs heading — three restrained options</h1>
            {[
              [
                "a",
                "A · Original scale, calmer leading",
                "36px / 1.12, −0.015em",
              ],
              ["b", "B · Balanced compact", "34px / 1.16, −0.01em"],
              ["c", "C · Quiet and compact", "32px / 1.2, normal tracking"],
            ].map(([key, label, spec]) => (
              <section className={"heading-option option-" + key} key={key}>
                <h2>{label}</h2>
                <small>{spec}</small>
                <div className="heading-sample">
                  <h3>
                    <span>Your next move</span>
                    <em>is on the radar.</em>
                  </h3>
                  <p>
                    Discover open roles, explore new companies and find
                    opportunities directly from the source.
                  </p>
                  <div className="sample-search">
                    <Search size={18} />
                    <span>Role, company or city</span>
                    <ArrowRight size={18} />
                  </div>
                </div>
              </section>
            ))}
          </main>
        ) : (
          <main className="companies-preview" id="main">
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
                setCommitted(query);
                setPage(1);
              }}
            >
              <Search size={20} aria-hidden="true" />
              <SearchAutocomplete
                id="company-preview-query"
                value={query}
                onChange={setQuery}
                label="Search companies"
                placeholder="Search companies"
                recentKey="careerradar.f7.preview.recent"
                showSubmitButton={false}
                onSearch={(v) => {
                  setQuery(v);
                  setCommitted(v);
                  setPage(1);
                }}
                choices={companies.map((c) => ({
                  value: c.name,
                  kind: "Company",
                }))}
              />
              <button aria-label="Search companies now" type="submit">
                <ArrowRight size={20} aria-hidden="true" />
              </button>
            </form>
            <div className="directory-controls">
              <button
                ref={trigger}
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => {
                  setDraft({ ...filters });
                  setOpen(true);
                }}
              >
                <SlidersHorizontal size={16} />
                Filters
                {chips.length ? (
                  <span className="filter-count">{chips.length}</span>
                ) : null}
              </button>
              <button
                aria-pressed={filters.added}
                onClick={() => {
                  setFilters({ ...filters, added: !filters.added });
                  setPage(1);
                  setKnown(1);
                }}
              >
                Newly added{filters.added ? <Check size={15} /> : null}
              </button>
            </div>
            {chips.length ? (
              <div className="filter-chips" aria-label="Active filters">
                {chips.map(([key, value]) => (
                  <button
                    key={key}
                    aria-label={"Remove " + value}
                    onClick={() => {
                      setFilters({
                        ...filters,
                        [key!]: key === "added" ? false : "",
                      });
                      setPage(1);
                      setKnown(1);
                    }}
                  >
                    {value}
                    <X size={14} />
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
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value);
                    setPage(1);
                    setKnown(1);
                  }}
                >
                  <option value="recent">Recently added</option>
                  <option value="name">Company name</option>
                </select>
              </label>
            </div>
            <p className="results-summary" aria-live="polite">
              {loading
                ? "Loading companies…"
                : error
                  ? ""
                  : empty
                    ? "No matching companies"
                    : mode === "default"
                      ? visible.length + " controlled company examples"
                      : "Controlled edge-case layout"}
            </p>
            {notice ? (
              <p className="preview-notice" role="status">
                {notice}
              </p>
            ) : null}
            {loading ? (
              <div
                className="company-grid skeleton-grid"
                role="status"
                aria-label="Loading company cards"
              >
                {Array.from({ length: 6 }, (_, i) => (
                  <div
                    className="company-card skeleton"
                    key={i}
                    aria-hidden="true"
                  >
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                ))}
              </div>
            ) : error ? (
              <section className="directory-state" role="alert">
                <Building2 size={28} />
                <h2>We couldn’t load companies.</h2>
                <p>Try again in a moment.</p>
                <button onClick={retry}>
                  Try again <ArrowRight size={16} />
                </button>
              </section>
            ) : empty ? (
              <section className="directory-state">
                <Building2 size={28} />
                <h2>No matching companies.</h2>
                <p>Try another search or clear your filters.</p>
                <button
                  onClick={() => {
                    reset();
                    setMode("default");
                  }}
                >
                  Clear search and filters
                </button>
              </section>
            ) : (
              <>
                <div className="company-grid">
                  {(mode === "missing"
                    ? [
                        {
                          id: "missing",
                          name: "Company name",
                          logoUrl: "/company-logos/not-a-real-logo.png",
                        },
                        ...companies
                          .slice(1, 6)
                          .map((c) => ({ id: c.id, name: c.name })),
                      ]
                    : mode === "long"
                      ? companies
                          .slice(0, 6)
                          .map((c) => ({
                            ...c,
                            name: "A deliberately long company name for research, technology and international operations",
                          }))
                      : visible
                  ).map(card)}
                </div>
                <nav
                  className="company-pagination"
                  aria-label="Company results pages"
                >
                  <button
                    disabled={page === 1}
                    aria-label="Previous page"
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft size={16} />
                    <span>Previous</span>
                  </button>
                  {Array.from({ length: known }, (_, i) => (
                    <button
                      aria-label={"Page " + (i + 1)}
                      aria-current={page === i + 1 ? "page" : undefined}
                      key={i}
                      onClick={() => setPage(i + 1)}
                    >
                      {i + 1}
                    </button>
                  ))}
                  <button
                    aria-label="Next page"
                    disabled={page * 24 >= results.length || mode !== "default"}
                    onClick={() => {
                      setPage(page + 1);
                      setKnown(Math.max(known, page + 1));
                    }}
                  >
                    <span>Next</span>
                    <ChevronRight size={16} />
                  </button>
                </nav>
                <p className="review-note pagination-note">
                  Preview: page 2 becomes reachable only after Next. No invented
                  distant pages or total page count.
                </p>
              </>
            )}
            <dialog
              ref={dialog}
              className="company-filter-sheet"
              aria-labelledby="filter-title"
              onCancel={(e) => {
                e.preventDefault();
                close();
              }}
            >
              <div className="filter-sheet-heading">
                <h2 id="filter-title">Filter companies</h2>
                <button onClick={close} aria-label="Close company filters">
                  <X size={20} />
                </button>
              </div>
              <div className="filter-sheet-content">
                <label>
                  Location
                  <select
                    aria-label="Company location"
                    value={draft.city}
                    onChange={(e) =>
                      setDraft({ ...draft, city: e.target.value })
                    }
                  >
                    <option value="">Any location</option>
                    <option>Bengaluru</option>
                    <option>Mumbai</option>
                  </select>
                </label>
                <label>
                  Industry
                  <select
                    aria-label="Company industry"
                    value={draft.industry}
                    onChange={(e) =>
                      setDraft({ ...draft, industry: e.target.value })
                    }
                  >
                    <option value="">Any industry</option>
                    <option>Source industry A</option>
                    <option>Source industry B</option>
                  </select>
                </label>
                <label className="filter-check">
                  <input
                    type="checkbox"
                    checked={draft.added}
                    onChange={(e) =>
                      setDraft({ ...draft, added: e.target.checked })
                    }
                  />
                  Newly added
                </label>
                <p className="review-note">
                  Options shown here are controlled fixtures. Production options
                  must come from validated facets.
                </p>
              </div>
              <footer>
                <button onClick={() => setDraft(clear)}>Clear filters</button>
                <button onClick={close}>Cancel</button>
                <button className="apply" onClick={apply}>
                  Apply filters <ArrowRight size={16} />
                </button>
              </footer>
            </dialog>
          </main>
        )}
        <PublicFooter />
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
