import { useEffect, useRef, useState } from "react";
import { LockKeyhole, ExternalLink, ArrowRight } from "lucide-react";
import { requestLinkAccess, type LinkAccess } from "../services/linkAccess.js";
import { safeExternalUrl } from "../domain/normalize.js";
function useLinks(
  userId: string | null,
  kind: "job" | "company",
  id: string,
  enabled = true,
) {
  const [access, setAccess] = useState<LinkAccess | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const version = useRef(0),
    owner = useRef(""),
    flight = useRef(false);
  const key = JSON.stringify([userId, kind, id, enabled]);
  useEffect(() => {
    const run = ++version.current;
    owner.current = key;
    setAccess(null);
    setError("");
    flight.current = Boolean(userId && enabled);
    setBusy(flight.current);
    if (userId && enabled)
      void requestLinkAccess(userId, kind, id)
        .then((value) => {
          if (version.current === run) setAccess(value);
        })
        .catch((e) => {
          if (version.current === run) setError(e.message);
        })
        .finally(() => {
          if (version.current === run) {
            flight.current = false;
            setBusy(false);
          }
        });
    return () => {
      version.current++;
    };
  }, [userId, kind, id, enabled, key]);
  const load = async (consume = false) => {
    if (!userId || busy || flight.current || !enabled || owner.current !== key)
      return;
    const run = version.current;
    flight.current = true;
    setBusy(true);
    setError("");
    try {
      const value = await requestLinkAccess(userId, kind, id, consume);
      if (run === version.current) setAccess(value);
    } catch (e) {
      if (run === version.current)
        setError(e instanceof Error ? e.message : "Please retry.");
    } finally {
      if (run === version.current) {
        flight.current = false;
        setBusy(false);
      }
    }
  };
  const current = owner.current === key;
  return {
    access: current ? access : null,
    busy: current ? busy : Boolean(userId && enabled),
    error: current ? error : "",
    unlock: () => load(kind === "job"),
    retry: () => load(false),
  };
}
export function CareersAccess({
  userId,
  companyId,
  returnPath,
}: {
  userId: string | null;
  companyId: string;
  returnPath: string;
}) {
  const { access, busy, error, unlock } = useLinks(
    userId,
    "company",
    companyId,
  );
  if (!userId)
    return (
      <a
        className="sf-company-official-link"
        href={"/login?redirect=" + encodeURIComponent(returnPath)}
      >
        <LockKeyhole size={14} />
        Careers · Sign in
      </a>
    );
  if (access?.unlocked)
    return (
      <>
        {access.urls
          .filter((link) => safeExternalUrl(link.url))
          .map((link, i) => (
            <a
              className="sf-company-official-link"
              key={i}
              href={safeExternalUrl(link.url)!}
              target="_blank"
              rel="noopener noreferrer"
            >
              {link.label}
              <ExternalLink size={14} />
            </a>
          ))}
      </>
    );
  return (
    <>
      <a className="sf-company-official-link" href="/pricing">
        <LockKeyhole size={14} />
        {busy ? "Checking access…" : "Careers · Pro"}
      </a>
      {error ? (
        <span className="cr-error" role="alert">
          {error}{" "}
          <button className="cr-text-button" onClick={() => void unlock()}>
            Retry
          </button>
        </span>
      ) : null}
    </>
  );
}
export function JobApplyAccess({
  userId,
  jobId,
  returnPath,
}: {
  userId: string | null;
  jobId: string;
  returnPath: string;
}) {
  const { access, busy, error, unlock, retry } = useLinks(userId, "job", jobId);
  const url = access?.unlocked ? safeExternalUrl(access.urls[0]?.url) : null;
  return (
    <>
      {!userId ? (
        <>
          <a
            className="auth-primary"
            href={"/login?redirect=" + encodeURIComponent(returnPath)}
          >
            <LockKeyhole size={16} />
            Sign in to unlock
          </a>
          <p className="sf-hint">
            3 free job-apply unlocks after sign-up. Pro unlocks more
            applications and company careers links.
          </p>
        </>
      ) : url ? (
        <a
          className="auth-primary"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Apply on company site
          <ExternalLink size={16} />
        </a>
      ) : busy ? (
        <button className="auth-primary" disabled>
          Checking access…
        </button>
      ) : access && access.remaining > 0 ? (
        <>
          <button className="auth-primary" onClick={() => void unlock()}>
            <LockKeyhole size={16} />
            Unlock apply link
          </button>
          <p className="sf-hint">
            {access.remaining} free{" "}
            {access.remaining === 1 ? "unlock" : "unlocks"} left. This uses one
            unlock; reopening this job is free.
          </p>
        </>
      ) : access ? (
        <>
          <a className="auth-primary" href="/pricing">
            <LockKeyhole size={16} />
            View Pro access
          </a>
          <p className="sf-hint">
            Your 3 free unlocks are used. Paid subscriptions are not available
            to purchase yet.
          </p>
        </>
      ) : null}
      {error ? (
        <p className="cr-error" role="alert">
          {error}{" "}
          <button className="cr-text-button" onClick={() => void retry()}>
            Retry access check
          </button>
        </p>
      ) : null}
    </>
  );
}

/** One controller shared by inline and sticky Job Details actions. */
export function useJobApplicationAccess(
  userId: string | null,
  jobId: string,
  enabled = true,
) {
  return useLinks(userId, "job", jobId, enabled);
}

/** Company-profile presentation only. The existing private company controller remains authoritative. */
export function CompanyCareerAccess({
  userId,
  companyId,
  returnPath,
}: {
  userId: string | null;
  companyId: string;
  returnPath: string;
}) {
  const { access, busy, error, retry } = useLinks(userId, "company", companyId);
  const links =
    access?.paid === true &&
    access.unlocked === true &&
    Array.isArray(access.urls)
      ? access.urls.filter(
          (v) => v && typeof v.url === "string" && safeExternalUrl(v.url),
        )
      : [];
  const unavailable = !!access?.paid && !busy && !error && !links.length;
  const title = !userId
    ? "Go straight to the source."
    : busy
      ? "Checking your access…"
      : error
        ? "We couldn’t check access."
        : unavailable
          ? "Career website unavailable"
          : links.length
            ? "Your career access is ready."
            : "Company career access";
  return (
    <section
      className="career-card"
      aria-labelledby="company-career-heading"
      aria-busy={busy}
    >
      <div className="card-label">
        <LockKeyhole size={17} />
        <span>Career website</span>
      </div>
      <h2 id="company-career-heading">{title}</h2>
      <p>
        {!userId
          ? "Sign in to check company career website access."
          : busy
            ? "Please wait while access is checked."
            : error
              ? "Try again in a moment."
              : unavailable
                ? "A career website is not available here right now."
                : links.length
                  ? "Your active Pro access includes this company’s career website."
                  : "Company career links are included with active Pro access. Free job application unlocks are separate."}
      </p>
      {!userId ? (
        <a
          className="primary"
          href={"/login?redirect=" + encodeURIComponent(returnPath)}
        >
          Sign in <ArrowRight size={17} />
        </a>
      ) : busy ? (
        <button className="primary" disabled>
          Checking access…
        </button>
      ) : error ? (
        <button className="primary" onClick={() => void retry()}>
          Try again
        </button>
      ) : unavailable ? (
        <button className="primary" disabled>
          Unavailable
        </button>
      ) : links.length ? (
        links.map((link, i) => (
          <a
            className="primary"
            href={safeExternalUrl(link.url)!}
            key={i}
            target="_blank"
            rel="noopener noreferrer"
          >
            {typeof link.label === "string" && link.label
              ? link.label
              : "Open career website"}
            <ExternalLink size={17} />
          </a>
        ))
      ) : (
        <>
          <button className="primary" disabled>
            Pro access — coming soon
          </button>
          <small>Purchases are not available yet.</small>
        </>
      )}
    </section>
  );
}
