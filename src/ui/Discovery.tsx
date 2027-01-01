import { ArrowRight, ExternalLink } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { safeExternalUrl } from "../domain/normalize.js";
import {
  loadOpportunityByPath,
  type Opportunity,
} from "../services/candidateWorkspace.js";
import { parseCompanyProfilePath } from "../services/companyProfileUrls.js";
import { normalizeSearchText } from "../services/directoryPolicy.js";
import {
  EMPTY_JOB_FILTERS,
  filterOpenings,
  type JobFilters,
} from "../services/discovery.js";
import { loadDiscoveryCompanies } from "../services/discoveryCompanies.js";
import { jobPath, parseJobPath } from "../services/jobUrls.js";
import type { LocalCompanyRecord } from "../services/localCompanyRepository.js";
import { loadOpportunityList } from "../services/opportunityList.js";
import {
  catalogueEnabled,
  catalogueFacets,
  catalogueJobs,
  type PublicFacets,
  type PublicJobPage,
} from "../services/publicCatalogueClient.js";
import { CompaniesBoard } from "./CompaniesBoard.js";
import { CompanyProfile } from "./CompanyProfile.js";
import { JobDetails } from "./JobDetails.js";
import { JobsPage } from "./JobsPage.js";
import { JobsBoard } from "./JobsBoard.js";
import { LoadingSkeleton } from "./LoadingSkeleton.js";
import { PricingSection } from "./PricingSection.js";
import { PublicCompanies } from "./PublicCompanies.js";
import {
  useSiteAccount as useAccount,
  type SiteAccount as Account,
} from "./SiteHeader.js";

import "./candidateWorkspace.css";
import "./discovery.css";

type Navigate = (path: string) => void;
function safePathId(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}
function External({
  url,
  children,
  primary = false,
  onClick,
}: {
  url: string | null | undefined;
  children: ReactNode;
  primary?: boolean;
  onClick?: () => void;
}) {
  const href = safeExternalUrl(url);
  return href ? (
    <a
      className={primary ? "auth-primary" : "sf-external"}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
    >
      {children}
      <ExternalLink size={14} />
    </a>
  ) : null;
}
function Stamp({ value }: { value: string | null }) {
  const valid = value && Number.isFinite(Date.parse(value));
  return (
    <>
      {valid
        ? new Date(value).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : "Not stated"}
    </>
  );
}
function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="sf-empty">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
function ErrorState({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <div className="sf-empty">
      <p className="cr-error" role="alert">
        {message}
      </p>
      <button className="auth-secondary" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

export function DiscoveryRoute({
  path,
  navigate,
}: {
  path: string;
  navigate: Navigate;
}) {
  const account = useAccount();
  return (
    <div
      className={
        "cr-workspace sf-discovery" +
        (["/jobs", "/explore", "/companies", "/dashboard", "/radar"].includes(
          path,
        )
          ? " sf-board-page"
          : "") +
        (path.startsWith("/jobs/") ? " sf-role-page" : "") +
        (path === "/companies" ? " sf-companies-page" : "") +
        (parseCompanyProfilePath(path) || path.startsWith("/companies/")
          ? " sf-company-profile-page"
          : "")
      }
    >
      <a className="sf-skip" href="#discovery-main">
        Skip to content
      </a>

      <main id="discovery-main" className="sf-main">
        {path === "/refer" ? (
          <section className="sf-empty">
            <p className="sf-section-label">Coming soon</p>
            <h1>Referrals, on CareerRadar.</h1>
            <p>
              We’re working on this. Explore jobs and companies while you wait.
            </p>
            <a className="auth-primary" href="/jobs">
              Explore jobs <ArrowRight size={16} />
            </a>
            <a
              className="cr-launch-preference"
              href="/settings#settings-notifications"
            >
              Save a preference for launch updates
            </a>
            <p className="sf-hint">
              Product emails are coming soon. No referral request is created.
            </p>
          </section>
        ) : path === "/pricing" ? (
          <Pricing />
        ) : parseCompanyProfilePath(path) || path.startsWith("/companies/") ? (
          <CompanyProfile key={path} path={path} />
        ) : path.startsWith("/companies") ? (
          catalogueEnabled ? (
            <PublicCompanies />
          ) : (
            <Companies
              key={account.userId ?? "public"}
              path={path}
              account={account}
            />
          )
        ) : path === "/jobs" ? (
          <JobsPage />
        ) : (
          <Jobs
            key={account.userId ?? "public"}
            path={path}
            account={account}
            navigate={navigate}
          />
        )}
      </main>
    </div>
  );
}

function Jobs({
  path,
  account,
  navigate,
}: {
  path: string;
  account: Account;
  navigate: Navigate;
}) {
  const [jobs, setJobs] = useState<Opportunity[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const [remote, setRemote] = useState<PublicJobPage | null>(null),
    [facets, setFacets] = useState<PublicFacets | null>(null),
    [cursor, setCursor] = useState<string | null>(null),
    [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => {
    if (catalogueEnabled && !path.startsWith("/jobs/"))
      void catalogueFacets()
        .then(setFacets)
        .catch(() => {});
  }, [revision, path]);
  const [filters, setFilters] = useState<JobFilters>(() => ({
    ...EMPTY_JOB_FILTERS,
    ...Object.fromEntries(
      [...new URLSearchParams(window.location.search)].filter(
        ([key]) => key in EMPTY_JOB_FILTERS,
      ),
    ),
  }));

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    if (!catalogueEnabled || cursor === null) setLoading(true);
    else setLoadingMore(true);
    setError("");
    const requestTimer = setTimeout(
      () => {
        void (
          path.startsWith("/jobs/")
            ? loadOpportunityByPath(path, controller.signal, revision > 0).then(
                (row) => (row ? [row] : []),
              )
            : catalogueEnabled
              ? catalogueJobs(filters, cursor, controller.signal).then(
                  (page) => {
                    if (active) setRemote(page);
                    return page.rows;
                  },
                )
              : loadOpportunityList({ force: revision > 0 })
        )
          .then((rows) => {
            if (active)
              setJobs((current) =>
                catalogueEnabled && cursor !== null
                  ? [
                      ...current,
                      ...rows.filter(
                        (row) => !current.some((old) => old.id === row.id),
                      ),
                    ]
                  : rows,
              );
          })
          .catch((err) => {
            if (active && err.message === "CATALOGUE_CURSOR_EXPIRED") {
              setCursor(null);
              setJobs([]);
              setRemote(null);
            } else if (active) setError(err.message);
          })
          .finally(() => {
            if (active) {
              setLoading(false);
              setLoadingMore(false);
            }
          });
      },
      catalogueEnabled && !path.startsWith("/jobs/") ? 400 : 0,
    );
    return () => {
      active = false;
      controller.abort();
      clearTimeout(requestTimer);
    };
  }, [revision, path, ...(catalogueEnabled ? [filters, cursor] : [])]);
  useEffect(() => {
    const route = parseJobPath(path);
    const selected = jobs[0];
    if (
      path.startsWith("/jobs/") &&
      route &&
      "id" in route &&
      selected?.company_slug &&
      selected.role_slug
    ) {
      const canonical = jobPath(selected);
      if (window.location.pathname !== canonical) {
        window.history.replaceState({}, "", canonical + window.location.search);
        window.dispatchEvent(new PopStateEvent("popstate"));
      }
    }
  }, [path, jobs]);
  useEffect(() => {
    const restore = () => {
      setCursor(null);
      setFilters({
        ...EMPTY_JOB_FILTERS,
        ...Object.fromEntries(
          [...new URLSearchParams(location.search)].filter(
            ([key]) => key in EMPTY_JOB_FILTERS,
          ),
        ),
      });
    };
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  const visible = useMemo(
    () => (catalogueEnabled ? jobs : filterOpenings(jobs, filters)),
    [jobs, filters],
  );
  const update = (key: keyof JobFilters, value: string) => {
    const next = {
      ...filters,
      [key]: value,
      ...(key === "company" ? { companyId: "" } : {}),
    };
    setCursor(null);
    setFilters(next);

    const query = new URLSearchParams(
      Object.entries(next).filter(
        ([key, value]) =>
          value && value !== EMPTY_JOB_FILTERS[key as keyof JobFilters],
      ),
    );
    window.history.replaceState({}, "", path + (query.size ? "?" + query : ""));
  };
  const reset = () => {
    setCursor(null);
    setFilters({ ...EMPTY_JOB_FILTERS });

    window.history.replaceState({}, "", path);
  };
  if (path.startsWith("/jobs/")) {
    const selectedJob = jobs[0] ?? null;
    return (
      <>
        {loading ? (
          <LoadingSkeleton label="Loading role" rows={7} />
        ) : error ? (
          <ErrorState
            message={error}
            retry={() => setRevision((value) => value + 1)}
          />
        ) : selectedJob ? (
          <JobDetails
            key={selectedJob.id}
            job={selectedJob}
            account={account}
            navigate={navigate}
          />
        ) : (
          <Empty title="This role is unavailable.">
            <p>It may have been removed or is no longer published.</p>
            <a className="auth-primary" href="/jobs">
              Explore current openings
            </a>
          </Empty>
        )}
      </>
    );
  }
  return (
    <JobsBoard
      dashboard={path === "/dashboard" || path === "/radar"}
      server={
        catalogueEnabled && remote
          ? {
              total: remote.total,
              searchNotice: remote.searchNotice,
              globalTotal: facets?.total ?? remote.total,
              postedCounts: remote.postedCounts,
              featured: facets?.featured ?? [],
              companies: facets?.companies ?? [],
              locations: facets?.locations ?? [],
              loadingMore,
              hasMore: Boolean(remote.nextCursor),
              onMore: () => {
                if (remote.nextCursor) setCursor(remote.nextCursor);
              },
            }
          : undefined
      }
      jobs={jobs}
      visible={visible}
      filters={filters}
      loading={loading}
      error={error}
      userId={account.userId}
      profile={account.snapshot?.profile ?? null}
      accountLoading={account.loading}
      update={update}
      reset={reset}
      retry={() => setRevision((value) => value + 1)}
      navigate={navigate}
    />
  );
}
function Companies({ path, account }: { path: string; account: Account }) {
  const [addedOnly, setAddedOnly] = useState(
    new URLSearchParams(window.location.search).get("added") === "1",
  );
  const [rows, setRows] = useState<LocalCompanyRecord[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const [query, setQuery] = useState(
      new URLSearchParams(window.location.search).get("q") ?? "",
    ),
    [city, setCity] = useState(
      new URLSearchParams(window.location.search).get("city") ?? "",
    ),
    [industry, setIndustry] = useState(""),
    [limit, setLimit] = useState(24);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void loadDiscoveryCompanies()
      .then((data) => {
        if (active) setRows(data);
      })
      .catch(() => {
        if (active) setError("Company research could not be loaded.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision, path]);
  const filtered = useMemo(
    () =>
      rows
        .filter((row) =>
          normalizeSearchText(
            `${row.name} ${row.industry ?? ""} ${row.headquarters ?? ""} ${row.cityAssociations
              .flatMap((item) => [item.city, item.datasetCity])
              .filter(Boolean)
              .join(" ")}`,
          ).includes(normalizeSearchText(query)),
        )
        .filter(
          (row) =>
            !city ||
            row.cityAssociations.some((item) =>
              normalizeSearchText(item.datasetCity || item.city || "").includes(
                normalizeSearchText(city),
              ),
            ),
        )
        .filter((row) => !industry || row.industry === industry)
        .filter((row) => !addedOnly || Boolean(row.addedAt))
        .sort(
          (a, b) =>
            (b.addedAt ?? " ").localeCompare(a.addedAt ?? " ") ||
            a.name.localeCompare(b.name),
        ),
    [rows, query, city, industry, addedOnly],
  );
  const industries = useMemo(
    () =>
      [
        ...new Set(
          rows
            .map((row) => row.industry)
            .filter((value): value is string => Boolean(value)),
        ),
      ].sort(),
    [rows],
  );
  return (
    <CompaniesBoard
      rows={rows}
      visible={filtered}
      query={query}
      city={city}
      industry={industry}
      industries={industries}
      addedOnly={addedOnly}
      loading={loading}
      error={error}
      limit={limit}
      setQuery={(value) => {
        setQuery(value);
        setLimit(24);
      }}
      setCity={(value) => {
        setCity(value);
        setLimit(24);
      }}
      setIndustry={(value) => {
        setIndustry(value);
        setLimit(24);
      }}
      setAddedOnly={(value) => {
        setAddedOnly(value);
        setLimit(24);
      }}
      more={() => setLimit((value) => value + 24)}
      retry={() => setRevision((value) => value + 1)}
    />
  );
}
function Pricing() {
  return <PricingSection standalone />;
}
