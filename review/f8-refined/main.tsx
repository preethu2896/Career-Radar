import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  LockKeyhole,
  Search,
  MapPin,
  ChevronLeft,
  ChevronRight,
  Building2,
} from "lucide-react";
import { ProductNavigation } from "../../src/ui/SiteHeader.js";
import { PublicFooter } from "../../src/ui/PublicFooter.js";
import { CompanyLogo } from "../../src/ui/CompanyLogo.js";
import { jobPostedDate } from "../../src/services/jobPostedDate.js";
import "./preview.css";
const args = new URLSearchParams(location.search);
const accessStates = [
  "signed-out",
  "free",
  "paid",
  "expired",
  "checking",
  "failure",
  "unavailable",
];
const pageStates = [
  "default",
  "long-name",
  "long-description",
  "missing-logo",
  "missing-info",
  "zero-jobs",
  "unknown-count",
  "loading",
  "company-error",
  "jobs-error",
  "related",
];
// Structural text only; no employer facts, source records or protected destinations.
const description =
  "Source-provided company information appears here. This controlled paragraph demonstrates the reading layout and is not a factual description of an employer.";
const roles = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  title:
    i === 2
      ? "A long source-supplied role title spanning multiple responsibilities"
      : "Source role title " + String(i + 1).padStart(2, "0"),
  location: i % 3 === 1 ? undefined : "Source location",
  workplace: i % 3 === 0 ? "Remote" : i % 3 === 1 ? "Hybrid" : "Onsite",
  employment: i % 2 ? "Full-time" : undefined,
  salary: i === 0 ? "Supplied salary field" : undefined,
  posted:
    i % 3 === 0
      ? new Date(Date.now() - 86400000 * (i + 1)).toISOString()
      : undefined,
}));
function App() {
  const [state, setState] = useState(args.get("state") || "default"),
    [access, setAccess] = useState(args.get("access") || "signed-out"),
    [signed, setSigned] = useState(
      args.get("account") === "signed-in" ||
        (!!args.get("access") && args.get("access") !== "signed-out"),
    ),
    [page, setPage] = useState(1),
    [known, setKnown] = useState(1),
    [query, setQuery] = useState(""),
    [work, setWork] = useState(""),
    [sort, setSort] = useState("posted"),
    [expanded, setExpanded] = useState(false),
    [notice, setNotice] = useState("");
  const missing = state === "missing-info",
    name =
      state === "long-name"
        ? "A deliberately long company name for technology, research and international operations"
        : "Company name";
  const filtered = (state === "zero-jobs" ? [] : roles).filter(
    (r) =>
      (!query || r.title.toLowerCase().includes(query.toLowerCase())) &&
      (!work || r.workplace === work),
  );
  const shown = (sort === "checked" ? [...filtered].reverse() : filtered).slice(
    (page - 1) * 15,
    page * 15,
  );
  const ordinaryWebsite = missing ? null : "https://example.org";
  const accessCopy: Record<
    string,
    { title: string; body: string; action: string }
  > = {
    "signed-out": {
      title: "Visit the career website",
      body: "Sign in to check your access. Company career links require active Pro access.",
      action: "Sign in",
    },
    free: {
      title: "Company career access",
      body: "Company career links are included with active Pro access. Free job application unlocks are separate.",
      action: "Pro access — coming soon",
    },
    paid: {
      title: "Your career access is ready.",
      body: "Your active Pro access includes this company’s career website.",
      action: "Open career website",
    },
    expired: {
      title: "Company career access",
      body: "An active Pro pass is required for company career links.",
      action: "Pro access — coming soon",
    },
    checking: {
      title: "Checking your access…",
      body: "Please wait while access is checked.",
      action: "Checking access…",
    },
    failure: {
      title: "We couldn’t check access.",
      body: "Try again in a moment.",
      action: "Try again",
    },
    unavailable: {
      title: "Career website unavailable",
      body: "A career website is not available here right now.",
      action: "Unavailable",
    },
  };
  const current = accessCopy[access] ?? accessCopy["signed-out"]!;
  function resetRoles() {
    setQuery("");
    setWork("");
    setPage(1);
    setKnown(1);
  }
  function changeState(v: string) {
    setState(v);
    setPage(1);
    setKnown(1);
    setQuery("");
    setWork("");
    setNotice("");
  }
  const card = (
    <section
      className="career-card"
      id="career-access"
      tabIndex={-1}
      aria-labelledby="career-heading"
      aria-busy={access === "checking"}
    >
      <div className="card-label">
        <LockKeyhole size={17} />
        <span>Career website</span>
      </div>
      <h2 id="career-heading">{current.title}</h2>
      <p>{current.body}</p>
      <button
        className="primary"
        disabled={[
          "paid",
          "free",
          "expired",
          "checking",
          "unavailable",
        ].includes(access)}
        onClick={() =>
          access === "failure"
            ? setNotice(
                "Preview retry only; no private access request is made. Choose a state in the review controls.",
              )
            : setNotice(
                "Preview navigation: existing /login route. No authentication request was made.",
              )
        }
      >
        {current.action}
        <ArrowRight size={17} />
      </button>
      {["free", "expired"].includes(access) ? (
        <small>Purchases are not available yet.</small>
      ) : null}
    </section>
  );
  return (
    <>
      <details className="review-tools">
        <summary>F8 revised review · controlled structural fixtures</summary>
        <div>
          <a href="../">Comparison gallery</a>
          <a href="../../f8-company-profile/interactive/">Previous F8</a>
          <label>
            Page state
            <select
              aria-label="Preview page state"
              value={state}
              onChange={(e) => changeState(e.target.value)}
            >
              {pageStates.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Career access
            <select
              aria-label="Preview access state"
              value={access}
              onChange={(e) => {
                setAccess(e.target.value);
                setSigned(e.target.value !== "signed-out");
              }}
            >
              {accessStates.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <button onClick={() => setSigned(!signed)}>
            {signed ? "Signed-in presentation" : "Guest presentation"}
          </button>
          <p>
            All names, descriptions, roles and counts are structural examples,
            not employer facts. Paid-link action is intentionally disabled: no
            protected URL is present. Expired/unavailable wording is proposed;
            current API does not distinguish expiry reasons.
          </p>
        </div>
      </details>
      <div
        className="cr-site-shell"
        onClickCapture={(e) => {
          const a = (e.target as Element).closest("a");
          const href = a?.getAttribute("href");
          if (href?.startsWith("/") || href === "https://example.org") {
            e.preventDefault();
            setNotice(
              href === "https://example.org"
                ? "Ordinary public website placement only; example.org is not an employer website."
                : "Existing route destination: " +
                    href +
                    ". Navigation is contained within this review.",
            );
          }
        }}
      >
        <ProductNavigation
          path="/companies/structural-review"
          account={{
            snapshot: null,
            userId: signed ? "controlled-user" : null,
            loading: false,
            error: "",
            retry: () => {},
          }}
          onSignOut={() => {
            setSigned(false);
            setNotice("Preview presentation only; no real session changed.");
          }}
        />
        <main className="profile-review">
          <a className="back-link" href="/companies">
            <ArrowLeft size={17} />
            Back to companies
          </a>
          {state === "loading" ? (
            <div
              className="profile-loading"
              role="status"
              aria-label="Loading company"
            >
              <span />
              <span />
              <span />
              <span />
            </div>
          ) : state === "company-error" ? (
            <section className="state" role="alert">
              <Building2 size={28} />
              <h1>We couldn’t load this company.</h1>
              <p>Try again in a moment.</p>
              <button onClick={() => changeState("default")}>Try again</button>
            </section>
          ) : (
            <>
              <header className="company-identity">
                <div className="identity-name">
                  <CompanyLogo
                    name={name}
                    logoUrl={
                      state === "missing-logo"
                        ? null
                        : "/company-logos/atlan.png"
                    }
                    className="identity-logo"
                  />
                  <div>
                    <h1>{name}</h1>
                    <div className="identity-meta">
                      {!missing ? (
                        <>
                          <span>Source industry</span>
                          <span>Source location</span>
                        </>
                      ) : null}
                      {!["unknown-count", "jobs-error"].includes(state) ? (
                        <a href="#open-roles">
                          {state === "zero-jobs" ? 0 : 18} open roles
                        </a>
                      ) : null}
                    </div>
                  </div>
                </div>
                <nav aria-label="Company sections">
                  <a href="#open-roles" className="roles-jump">
                    Open roles <ArrowRight size={15} />
                  </a>
                  {!missing ? <a href="#overview">About</a> : null}
                  <a href="#career-access">Career access</a>
                </nav>
              </header>
              <div className="profile-columns">
                <div className="profile-main">
                  {!missing ? (
                    <section className="overview" id="overview">
                      <div className="overview-heading">
                        <h2>About {name}</h2>
                        {ordinaryWebsite ? (
                          <a
                            className="ordinary-website"
                            href={ordinaryWebsite}
                          >
                            Company website <ExternalLink size={14} />
                          </a>
                        ) : null}
                      </div>
                      <div className="source-prose">
                        {(state === "long-description"
                          ? expanded
                            ? Array.from({ length: 14 }, () => description)
                            : [description, description]
                          : [description]
                        ).map((s, i) => (
                          <p key={i}>{s}</p>
                        ))}
                      </div>
                      {state === "long-description" ? (
                        <button
                          className="text-action"
                          aria-expanded={expanded}
                          onClick={() => setExpanded(!expanded)}
                        >
                          {expanded ? "Show less" : "Read full overview"}
                        </button>
                      ) : null}
                    </section>
                  ) : null}

                  <section className="open-roles" id="open-roles">
                    <div className="roles-heading">
                      <h2>Open roles</h2>
                      {!["unknown-count", "jobs-error"].includes(state) ? (
                        <span className="page-summary" aria-live="polite">
                          {state === "zero-jobs"
                            ? "No roles listed"
                            : `${shown.length} roles on this page`}
                        </span>
                      ) : null}
                    </div>
                    <form
                      className="role-search"
                      onSubmit={(e) => e.preventDefault()}
                    >
                      <Search size={18} />
                      <input
                        aria-label="Search company roles"
                        placeholder="Search this company’s roles"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setPage(1);
                          setKnown(1);
                        }}
                      />
                      <button aria-label="Search roles">
                        <ArrowRight size={18} />
                      </button>
                    </form>
                    <div className="role-controls">
                      <div
                        className="workplace-options"
                        role="group"
                        aria-label="Workplace"
                      >
                        {["", "Remote", "Hybrid", "Onsite"].map((v) => (
                          <button
                            type="button"
                            key={v}
                            aria-pressed={work === v}
                            onClick={() => {
                              setWork(work === v ? "" : v);
                              setPage(1);
                              setKnown(1);
                            }}
                          >
                            {v || "All"}
                          </button>
                        ))}
                      </div>
                      <label>
                        Sort by
                        <select
                          aria-label="Sort company roles"
                          value={sort}
                          onChange={(e) => {
                            setSort(e.target.value);
                            setPage(1);
                            setKnown(1);
                          }}
                        >
                          <option value="posted">Newest posted</option>
                          <option value="checked">Recently checked</option>
                        </select>
                      </label>
                    </div>
                    {(query || work) && state !== "jobs-error" ? (
                      <div
                        className="active-role-filters"
                        aria-label="Applied role filters"
                      >
                        {query ? (
                          <button
                            onClick={() => {
                              setQuery("");
                              setPage(1);
                              setKnown(1);
                            }}
                            aria-label="Remove role search"
                          >
                            “{query}” <span aria-hidden="true">×</span>
                          </button>
                        ) : null}
                        {work ? (
                          <button
                            onClick={() => {
                              setWork("");
                              setPage(1);
                              setKnown(1);
                            }}
                            aria-label="Remove workplace filter"
                          >
                            {work} <span aria-hidden="true">×</span>
                          </button>
                        ) : null}
                        <button
                          className="clear-role-filters"
                          onClick={resetRoles}
                        >
                          Clear all
                        </button>
                      </div>
                    ) : null}
                    {state === "jobs-error" ? (
                      <div className="state" role="alert">
                        <h3>We couldn’t load roles.</h3>
                        <p>Try again in a moment.</p>
                        <button onClick={() => changeState("default")}>
                          Try again
                        </button>
                      </div>
                    ) : state === "zero-jobs" || !filtered.length ? (
                      <div className="state">
                        <h3>
                          {state === "zero-jobs"
                            ? "No available roles listed."
                            : "No matching roles."}
                        </h3>
                        <p>
                          {state === "zero-jobs"
                            ? "Availability can change. Explore other companies for more opportunities."
                            : "Try adjusting your search or workplace filter."}
                        </p>
                        {state === "zero-jobs" ? (
                          <a className="state-exit" href="/companies">
                            Explore other companies <ArrowRight size={15} />
                          </a>
                        ) : (
                          <button onClick={resetRoles}>
                            Clear search and filters
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="role-list">
                          {shown.map((r) => (
                            <article className="role-card" key={r.id}>
                              <div className="role-card-top">
                                <CompanyLogo name={name} />
                                <div>
                                  <h3>{r.title}</h3>
                                  <p>{name}</p>
                                </div>
                              </div>
                              <div className="role-metadata">
                                {r.location ? (
                                  <span>
                                    <MapPin size={13} />
                                    {r.location}
                                  </span>
                                ) : null}
                                <span>{r.workplace}</span>
                                {r.employment ? (
                                  <span>{r.employment}</span>
                                ) : null}
                                {r.salary ? <span>{r.salary}</span> : null}
                              </div>
                              <footer>
                                {jobPostedDate(r.posted) ? (
                                  <time>{jobPostedDate(r.posted)}</time>
                                ) : (
                                  <span />
                                )}
                                <a href="/jobs/controlled-employer/controlled-role">
                                  View role <ArrowRight size={15} />
                                </a>
                              </footer>
                            </article>
                          ))}
                        </div>
                        <nav
                          className="pagination"
                          aria-label="Company role pages"
                        >
                          <button
                            aria-label="Previous page"
                            disabled={page === 1}
                            onClick={() => setPage(page - 1)}
                          >
                            <ChevronLeft size={16} />
                            <span>Previous</span>
                          </button>
                          {Array.from({ length: known }, (_, i) => (
                            <button
                              key={i}
                              aria-label={"Page " + (i + 1)}
                              aria-current={page === i + 1 ? "page" : undefined}
                              onClick={() => setPage(i + 1)}
                            >
                              {i + 1}
                            </button>
                          ))}
                          <button
                            aria-label="Next page"
                            disabled={page * 15 >= filtered.length}
                            onClick={() => {
                              setPage(page + 1);
                              setKnown(Math.max(known, page + 1));
                            }}
                          >
                            <span>Next</span>
                            <ChevronRight size={16} />
                          </button>
                        </nav>
                      </>
                    )}
                  </section>
                  {state === "related" ? (
                    <section className="related">
                      <h2>More companies to explore</h2>
                      <p>
                        Controlled examples of existing location-based
                        related-company support.
                      </p>
                      {["A", "B", "C"].map((v) => (
                        <a key={v} href="/companies">
                          Company name {v}
                          <ArrowRight size={15} />
                        </a>
                      ))}
                    </section>
                  ) : null}
                </div>
                <aside className="profile-aside">
                  {card}
                  <section className="access-guidance">
                    <h2>Applying to a role?</h2>
                    <p>
                      Open a role to read its full description and check
                      application access.
                    </p>
                    <p>
                      Browsing is free. Application links follow your existing
                      unlock allowance or active Pro access.
                    </p>
                    <a href="#open-roles">
                      Browse this company’s roles <ArrowRight size={15} />
                    </a>
                  </section>
                </aside>
              </div>
            </>
          )}
          {notice ? (
            <p className="review-notice" role="status">
              {notice}
            </p>
          ) : null}
        </main>
        <PublicFooter />
      </div>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
