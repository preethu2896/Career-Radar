import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import {
  explainOpportunity,
  isRecentOpening,
  loadCompanyOpenings,
  type Opportunity,
} from "../services/candidateWorkspace.js";
import { companyProfilePath } from "../services/companyProfileUrls.js";
import { splitJobDescription } from "../services/jobDescription.js";
import { removeOpeningAboutHeading } from "../services/descriptionBlocks.js";
import { jobPath } from "../services/jobUrls.js";
import { jobPostedDate } from "../services/jobPostedDate.js";
import {
  cleanRoleDescription,
  statedRequirements,
} from "../services/roleContent.js";
import { CompanyLogo } from "./CompanyLogo.js";
import { JobApplication } from "./JobApplication.js";
import { LoadingSkeleton } from "./LoadingSkeleton.js";
import type { SiteAccount } from "./SiteHeader.js";
import { StructuredDescription } from "./StructuredDescription.js";
// These existing shared rules are also used by CompanyProfile; keep them intact.
import "./jobDetails.css";
import "./jobDetailsEditorial.css";
const stated = (value: string | null | undefined) =>
  Boolean(
    value?.trim() &&
    !/^(?:not stated|not specified|not provided|unknown|n\/?a|none|not disclosed|[-—])\.?$/i.test(
      value.trim(),
    ),
  );
export function JobDetails({
  job,
  account,
}: {
  job: Opportunity;
  account: SiteAccount;
  navigate: (path: string) => void;
}) {
  const [company, setCompany] = useState<{
      jobs: Opportunity[];
      total: number;
    } | null>(null),
    [companyLoading, setCompanyLoading] = useState(true),
    [companyError, setCompanyError] = useState(false),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setCompany(null);
    setCompanyLoading(true);
    setCompanyError(false);
    void loadCompanyOpenings(job, controller.signal, revision > 0)
      .then((value) => {
        if (active) setCompany(value);
      })
      .catch(() => {
        if (active) setCompanyError(true);
      })
      .finally(() => {
        if (active) setCompanyLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [job.id, job.company_id, job.company_name, revision]);
  const parts = splitJobDescription(job.description, job.company_name);
  const roleText = cleanRoleDescription(parts.roleText, job.title);
  const companyText = removeOpeningAboutHeading(
    parts.companyText,
    job.company_name,
  );
  const companyHref =
    job.company_profile_path ||
    companyProfilePath({ name: job.company_name, location: job.location });
  const metadata = [job.location, job.work_mode, job.employment_type].filter(
    (v): v is string => stated(v),
  );
  const posted = jobPostedDate(job.published_at);
  const profile = account.snapshot?.profile;
  const explanation = profile ? explainOpportunity(job, profile) : null;
  const information = [
    ...(stated(job.salary)
      ? [["Salary", job.salary!] as [string, string]]
      : []),
    ...statedRequirements(job),
  ];
  return (
    <article className="job-detail">
      <a className="jd-back" href="/jobs">
        <ArrowLeft size={16} aria-hidden="true" />
        Back to jobs
      </a>
      <div className="jd-layout">
        <header className="jd-header">
          <div className="jd-company-identity">
            <CompanyLogo
              name={job.company_name}
              companyId={job.company_id}
              logoUrl={job.company_logo_url}
              className="jd-company-logo"
            />
            <a href={companyHref}>
              {job.company_name}
              <ArrowRight size={14} aria-hidden="true" />
            </a>
          </div>
          <h1>{job.title}</h1>
          {metadata.length || posted ? (
            <div className="jd-role-meta">
              {metadata.length ? (
                <ul aria-label="Role details">
                  {metadata.map((value, i) => (
                    <li key={i}>{value}</li>
                  ))}
                </ul>
              ) : null}
              {posted ? (
                <p className="jd-posted">
                  <time dateTime={job.published_at!}>{posted}</time>
                </p>
              ) : null}
            </div>
          ) : null}
        </header>
        <aside
          className="jd-side"
          aria-label="Application and company information"
        >
          <JobApplication
            key={job.id}
            userId={account.userId}
            jobId={job.id}
            returnPath={jobPath(job)}
            available={isRecentOpening(job)}
          />
          <section className="jd-company-context">
            <h2>About the company</h2>
            <p className="jd-company-name">{job.company_name}</p>
            {companyText ? <StructuredDescription text={companyText} /> : null}
            <a href={companyHref}>
              Explore company profile
              <ArrowRight size={16} aria-hidden="true" />
            </a>
          </section>
        </aside>
        <div className="jd-body">
          <section className="jd-description">
            <h2>About this role</h2>
            {roleText ? (
              <StructuredDescription text={roleText} />
            ) : (
              <p>
                The source did not provide role-specific details for this
                opening.
              </p>
            )}
          </section>
          {stated(job.application_instructions) ? (
            <section className="jd-section">
              <h2>Application information</h2>
              <StructuredDescription text={job.application_instructions!} />
            </section>
          ) : null}
          {information.length ? (
            <section className="jd-section jd-additional">
              <h2>Additional role information</h2>
              <dl>
                {information.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              {explanation ? (
                <div className="jd-profile-context">
                  <h3>Compared with your profile</h3>
                  <p>
                    {explanation.reasons.join(" · ") ||
                      "No direct role or skill matches were found in the available details."}
                  </p>
                  {explanation.gap ? <p>{explanation.gap}</p> : null}
                  <p>Check the original requirements before applying.</p>
                </div>
              ) : null}
            </section>
          ) : null}
          <section
            className="jd-section jd-related"
            aria-labelledby="more-company-roles"
          >
            <h2 id="more-company-roles">More roles at this company</h2>
            {companyLoading ? (
              <LoadingSkeleton label="Loading company openings" rows={3} />
            ) : companyError ? (
              <>
                <p>We couldn’t load other roles.</p>
                <button
                  className="jd-text-button"
                  onClick={() => setRevision((n) => n + 1)}
                >
                  Try again
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </>
            ) : company?.jobs.length ? (
              <div className="jd-related-list">
                {company.jobs.map((other) => (
                  <RelatedJobCard key={other.id} job={other} />
                ))}
              </div>
            ) : (
              <p>No other roles from this company are available here.</p>
            )}
          </section>
        </div>
      </div>
    </article>
  );
}
export function RelatedJobCard({ job }: { job: Opportunity }) {
  const posted = jobPostedDate(job.published_at);
  return (
    <article>
      <CompanyLogo
        name={job.company_name}
        companyId={job.company_id}
        logoUrl={job.company_logo_url}
        className="jd-related-logo"
      />
      <div>
        <h3>{job.title}</h3>
        <p>
          {job.company_name}
          {stated(job.location) ? <> · {job.location}</> : null}
        </p>
        {posted ? (
          <p className="jd-posted">
            <time dateTime={job.published_at!}>{posted}</time>
          </p>
        ) : null}
      </div>
      <a
        className="jd-view-role"
        href={jobPath(job)}
        aria-label={"View role: " + job.title}
      >
        <ArrowRight size={18} aria-hidden="true" />
      </a>
    </article>
  );
}
