import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Search,
  MapPin,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useEffect, useState } from "react";
import { catalogueEnabled } from "../services/publicCatalogueClient.js";
import {
  companyPlace,
  companyProfilePath,
} from "../services/companyProfileUrls.js";
import {
  profileCount,
  profilePageTotal,
} from "../services/companyProfileState.js";
import { safeExternalUrl } from "../domain/normalize.js";
import { jobPostedDate } from "../services/jobPostedDate.js";
import { jobPath } from "../services/jobUrls.js";
import { pageWindow } from "../services/jobsPageState.js";
import { CompanyLogo } from "./CompanyLogo.js";
import { CompanyCareerAccess } from "./LinkAccess.js";
import { useSiteAccount } from "./SiteHeader.js";
import { StructuredDescription } from "./StructuredDescription.js";
import { removeOpeningAboutHeading } from "../services/descriptionBlocks.js";
import { LegacyCompanyProfile } from "./LegacyCompanyProfile.js";
import { useCompanyProfile } from "./useCompanyProfile.js";
import "./companyProfileEditorial.css";
export function CompanyProfile({ path }: { path: string }) {
  return catalogueEnabled ? (
    <EditorialCompanyProfile path={path} />
  ) : (
    <LegacyCompanyProfile path={path} />
  );
}
export function EditorialCompanyProfile({ path }: { path: string }) {
  const p = useCompanyProfile(path),
    account = useSiteAccount(),
    [expanded, setExpanded] = useState(false),
    [query, setQuery] = useState(p.filters.query);
  useEffect(() => setQuery(p.filters.query), [p.filters.query]);
  useEffect(() => {
    setExpanded(false);
    if (p.company)
      document.title = p.company.name + " jobs & company details | CareerRadar";
  }, [p.company?.id]);
  const c = p.company,
    place = c ? companyPlace(c) : null,
    location = [place?.city, place?.country]
      .filter((v) => v && !/^(unknown|unspecified)$/i.test(v))
      .join(", "),
    website = safeExternalUrl(c?.website),
    overview = p.overview ? removeOpeningAboutHeading(p.overview) : null;
  const rawCount = profileCount(c?.liveJobCount),
    total =
      !p.loading && !p.error && !p.unavailable && p.data
        ? profilePageTotal(p.data, p.page)
        : null;
  const filtered = !!p.filters.query || !!p.filters.workMode;
  const count =
    rawCount ??
    (!filtered &&
    total !== null &&
    (!p.data?.nextCursor ||
      total > (p.page - 1) * 15 + (p.data?.rows.length ?? 0))
      ? total
      : null);
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim() !== p.filters.query)
      p.change({ ...p.filters, query: query.trim() });
  }
  return (
    <section className="f8-profile">
      <a className="back-link" href="/companies">
        <ArrowLeft size={17} />
        Back to companies
      </a>
      {p.companyLoading ? (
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
      ) : p.companyError ? (
        <div className="state" role="alert">
          <h1>We couldn’t load this company.</h1>
          <p>Try again in a moment.</p>
          <button onClick={p.retryCompany}>Try again</button>
        </div>
      ) : !c ? (
        <div className="state">
          <h1>Company not found.</h1>
          <a href="/companies">Explore companies</a>
        </div>
      ) : (
        <>
          <header className="company-identity">
            <div className="identity-name">
              <CompanyLogo
                name={c.name}
                logoUrl={c.logoUrl}
                className="identity-logo"
              />
              <div>
                <h1>{c.name}</h1>
                <div className="identity-meta">
                  {c.industry ? <span>{c.industry}</span> : null}
                  {location ? <span>{location}</span> : null}
                  {count !== null ? (
                    <a href="#company-open-roles">
                      {count} open {count === 1 ? "role" : "roles"}
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
            <nav aria-label="Company sections">
              {overview ? <a href="#company-overview">Overview</a> : null}
              <a href="#company-open-roles">
                Open roles <ArrowRight size={15} />
              </a>
            </nav>
          </header>
          <div className="profile-columns">
            <div className="profile-main">
              {overview ? (
                <section
                  className={
                    "overview" +
                    (!expanded && overview.length > 600
                      ? " overview-collapsed"
                      : "")
                  }
                  id="company-overview"
                >
                  <h2>A closer look</h2>
                  <div className="source-prose">
                    <StructuredDescription text={overview} />
                  </div>
                  {overview.length > 600 ? (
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
              <section
                className="open-roles"
                id="company-open-roles"
                aria-busy={p.loading}
              >
                <div className="roles-heading">
                  <h2>Open roles</h2>
                  {total !== null ? (
                    <span>
                      {total} {total === 1 ? "role" : "roles"}
                    </span>
                  ) : null}
                </div>
                <form className="role-search" onSubmit={submit}>
                  <Search size={18} />
                  <input
                    aria-label="Search company roles"
                    placeholder="Search this company’s roles"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      p.change({ ...p.filters, query: e.target.value });
                    }}
                  />
                  <button aria-label="Search roles">
                    <ArrowRight size={18} />
                  </button>
                </form>
                <div className="role-controls">
                  <label>
                    Workplace
                    <select
                      aria-label="Workplace"
                      value={p.filters.workMode}
                      onChange={(e) =>
                        p.change({ ...p.filters, workMode: e.target.value })
                      }
                    >
                      <option value="">Any workplace</option>
                      {["Remote", "Hybrid", "Onsite"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Sort by
                    <select
                      aria-label="Sort company roles"
                      value={p.filters.sort}
                      onChange={(e) =>
                        p.change({ ...p.filters, sort: e.target.value })
                      }
                    >
                      <option value="posted">Newest posted</option>
                      <option value="checked">Recently checked</option>
                    </select>
                  </label>
                </div>
                {p.loading ? (
                  <div
                    className="roles-loading"
                    role="status"
                    aria-label="Loading roles"
                  >
                    {[0, 1, 2].map((v) => (
                      <div key={v} className="role-skeleton" />
                    ))}
                  </div>
                ) : p.unavailable ? (
                  <div className="state" role="status">
                    <h3>This page is no longer available.</h3>
                    <p>Return to the first page to see available roles.</p>
                    <button onClick={p.recover}>Return to first page</button>
                  </div>
                ) : p.error ? (
                  <div className="state" role="alert">
                    <h3>We couldn’t load roles.</h3>
                    <p>Try again in a moment.</p>
                    <button onClick={p.retry}>Try again</button>
                  </div>
                ) : p.data?.searchNotice ? (
                  <div className="state" role="status">
                    <h3>Keep typing to search.</h3>
                    <p>{p.data.searchNotice}</p>
                  </div>
                ) : p.data?.rows.length === 0 ? (
                  <div className="state">
                    <h3>
                      {filtered
                        ? "No matching roles."
                        : "No available roles listed."}
                    </h3>
                    <p>
                      {filtered
                        ? "Try adjusting your search or workplace filter."
                        : "Availability can change. Explore other companies for more opportunities."}
                    </p>
                    {filtered ? (
                      <button onClick={p.reset}>
                        Clear search and filters
                      </button>
                    ) : (
                      <a href="/companies">Explore companies</a>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="role-list">
                      {p.data?.rows.map((r) => (
                        <article className="role-card" key={r.id}>
                          <div className="role-card-top">
                            <CompanyLogo
                              name={r.company_name}
                              logoUrl={c.logoUrl}
                            />
                            <div>
                              <h3>{r.title}</h3>
                              <p>{r.company_name}</p>
                            </div>
                          </div>
                          <div className="role-metadata">
                            {r.location ? (
                              <span>
                                <MapPin size={13} />
                                {r.location}
                              </span>
                            ) : null}
                            {r.work_mode ? <span>{r.work_mode}</span> : null}
                            {r.employment_type ? (
                              <span>{r.employment_type}</span>
                            ) : null}
                            {r.salary ? <span>{r.salary}</span> : null}
                          </div>
                          <footer>
                            {jobPostedDate(r.published_at) ? (
                              <time>{jobPostedDate(r.published_at)}</time>
                            ) : (
                              <span />
                            )}
                            <a href={jobPath(r)}>
                              View role <ArrowRight size={15} />
                            </a>
                          </footer>
                        </article>
                      ))}
                    </div>
                    <nav className="pagination" aria-label="Company role pages">
                      <button
                        aria-label="Previous page"
                        disabled={p.page === 1 || p.loading}
                        onClick={() => p.onPage(p.page - 1)}
                      >
                        <ChevronLeft size={16} />
                        <span>Previous</span>
                      </button>
                      {pageWindow(p.pages, p.page, true).map((n, i) =>
                        n === "…" ? (
                          <span key={"gap" + i}>…</span>
                        ) : (
                          <button
                            key={n}
                            aria-label={"Page " + n}
                            aria-current={p.page === n ? "page" : undefined}
                            disabled={p.loading}
                            onClick={() => p.onPage(n)}
                          >
                            {n}
                          </button>
                        ),
                      )}
                      <button
                        aria-label="Next page"
                        disabled={
                          p.loading || !p.data?.nextCursor || p.page >= 20
                        }
                        onClick={() => p.onPage(p.page + 1)}
                      >
                        <span>Next</span>
                        <ChevronRight size={16} />
                      </button>
                    </nav>
                  </>
                )}
              </section>
            </div>
            <aside className="profile-aside">
              <CompanyCareerAccess
                userId={account.userId}
                companyId={c.id}
                returnPath={companyProfilePath(c)}
              />
              {c.industry || location || website ? (
                <section className="company-details">
                  <h2>Company details</h2>
                  <dl>
                    {c.industry ? (
                      <div>
                        <dt>Industry</dt>
                        <dd>{c.industry}</dd>
                      </div>
                    ) : null}
                    {location ? (
                      <div>
                        <dt>Location</dt>
                        <dd>{location}</dd>
                      </div>
                    ) : null}
                  </dl>
                  {website ? (
                    <a href={website} target="_blank" rel="noopener noreferrer">
                      Company website <ExternalLink size={15} />
                    </a>
                  ) : null}
                </section>
              ) : null}
            </aside>
          </div>
        </>
      )}
    </section>
  );
}
