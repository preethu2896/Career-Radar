import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Check, ExternalLink, LockKeyhole } from "lucide-react";
import { safeExternalUrl } from "../domain/normalize.js";
import type { LinkAccess } from "../services/linkAccess.js";
import { useJobApplicationAccess } from "./LinkAccess.js";

export function applicationPresentation({
  userId,
  available,
  access,
  busy,
  error,
  returnPath,
}: {
  userId: string | null;
  available: boolean;
  access: LinkAccess | null;
  busy: boolean;
  error: string;
  returnPath: string;
}) {
  if (!available)
    return {
      kind: "expired",
      title: "This role is no longer available.",
      copy: "It may have closed or need a fresh source check.",
      note: "Explore other opportunities while availability is confirmed.",
      label: "Application unavailable",
      disabled: true,
      href: null,
    };
  if (!userId)
    return {
      kind: "guest",
      title: "A direct route to apply.",
      copy: "Sign in to access your application unlocks.",
      note: "3 distinct free application links in total. Reopening an unlocked role uses no additional unlock.",
      label: "Sign in to unlock",
      disabled: false,
      href: "/login?redirect=" + encodeURIComponent(returnPath),
    };
  if (error)
    return {
      kind: "error",
      title: "We couldn’t check your access.",
      copy: "Your job description is still available to read.",
      note: "Try again before continuing to the application.",
      label: "Retry access check",
      disabled: false,
      href: null,
    };
  if (busy || !access)
    return {
      kind: "checking",
      title: "Checking application access.",
      copy: "Your job description is still available to read.",
      note: "No application link is shown until access is confirmed.",
      label: "Checking access…",
      disabled: true,
      href: null,
    };
  const url = access.unlocked ? safeExternalUrl(access.urls?.[0]?.url) : null;
  if (url)
    return {
      kind: access.paid ? "paid" : "unlocked",
      title: access.paid
        ? "Your Pro access is active."
        : "This role is already unlocked.",
      copy: "Continue to the employer’s original application.",
      note: access.paid
        ? "Application access is included in your active paid entitlement."
        : "Reopening this role uses no additional unlock.",
      label: "Apply on employer site",
      disabled: false,
      href: url,
    };
  if (
    !access.paid &&
    !access.unlocked &&
    Number.isInteger(access.remaining) &&
    access.remaining > 0 &&
    access.remaining <= 3
  )
    return {
      kind: "free",
      title: "Ready for your next move?",
      copy: `${access.remaining} free application ${access.remaining === 1 ? "unlock" : "unlocks"} remaining.`,
      note: "This uses one unlock. Reopening this role will not use another.",
      label: "Unlock application link",
      disabled: false,
      href: null,
    };
  if (!access.paid && !access.unlocked && access.remaining === 0)
    return {
      kind: "exhausted",
      title: "Your free unlocks are used.",
      copy: "You can keep browsing jobs and reading descriptions for free.",
      note: "Pro access is coming soon. Purchases are not available.",
      label: "View Pro access",
      disabled: false,
      href: "/pricing",
    };
  return {
    kind: "error",
    title: "Application access is unavailable.",
    copy: "Your job description is still available to read.",
    note: "Retry the access check before continuing.",
    label: "Retry access check",
    disabled: false,
    href: null,
  };
}
type View = ReturnType<typeof applicationPresentation>;
function ApplicationAction({ view, act }: { view: View; act: () => void }) {
  const ref = useRef<HTMLAnchorElement & HTMLButtonElement>(null),
    restore = useRef(false);
  useEffect(() => {
    if (view.href && restore.current) {
      ref.current?.focus({ preventScroll: true });
      restore.current = false;
    }
  }, [view.href]);
  const icon =
    view.kind === "paid" || view.kind === "unlocked" ? (
      <ExternalLink size={17} aria-hidden="true" />
    ) : (
      <ArrowRight size={17} aria-hidden="true" />
    );
  return view.href ? (
    <a
      ref={ref}
      className="jd-action"
      href={view.href}
      {...(view.kind === "paid" || view.kind === "unlocked"
        ? { target: "_blank", rel: "noopener noreferrer" }
        : {})}
    >
      {view.label}
      {icon}
    </a>
  ) : (
    <button
      ref={ref}
      className="jd-action"
      disabled={view.disabled}
      onClick={() => {
        restore.current = document.activeElement === ref.current;
        act();
      }}
    >
      {view.label}
      {icon}
    </button>
  );
}
/** One private access controller serves both visible presentations. */
export function JobApplication({
  userId,
  jobId,
  returnPath,
  available,
}: {
  userId: string | null;
  jobId: string;
  returnPath: string;
  available: boolean;
}) {
  const controller = useJobApplicationAccess(userId, jobId, available);
  const view = applicationPresentation({
    userId,
    available,
    ...controller,
    returnPath,
  });
  const card = useRef<HTMLElement>(null);
  const [cardVisible, setCardVisible] = useState(true),
    [footerVisible, setFooterVisible] = useState(false),
    [seen, setSeen] = useState(false);
  useEffect(() => {
    setSeen(false);
    setCardVisible(true);
    setFooterVisible(false);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === card.current) {
            setCardVisible(entry.isIntersecting);
            if (entry.isIntersecting) setSeen(true);
          } else setFooterVisible(entry.isIntersecting);
        }
      },
      { threshold: 0 },
    );
    if (card.current) observer.observe(card.current);
    const footer = document.querySelector(".cr-end");
    if (footer) observer.observe(footer);
    return () => observer.disconnect();
  }, [jobId]);
  const act = () => {
    void (view.kind === "free" ? controller.unlock() : controller.retry());
  };
  const visible = seen && !cardVisible && !footerVisible && !view.disabled;
  return (
    <>
      <section
        ref={card}
        className={
          "jd-access-card" + (view.kind === "error" ? " jd-access-failed" : "")
        }
        aria-labelledby="job-application-title"
        data-access-state={view.kind}
      >
        <div className="jd-access-eyebrow">
          <LockKeyhole size={15} aria-hidden="true" />
          Application access
        </div>
        <h2 id="job-application-title">{view.title}</h2>
        <p>{view.copy}</p>
        <ApplicationAction view={view} act={act} />
        <p
          className="jd-access-note"
          role={view.kind === "error" ? "alert" : undefined}
        >
          {view.note}
        </p>
        <div className="jd-access-assurance">
          <Check size={14} aria-hidden="true" />
          Apply on the employer’s own website
        </div>
      </section>
      {typeof document !== "undefined"
        ? createPortal(
            <div
              className="jd-mobile-application"
              hidden={!visible}
              aria-label="Application action"
            >
              <span>
                {view.kind === "free"
                  ? `${controller.access?.remaining} free unlocks left`
                  : view.kind === "paid"
                    ? "Pro access active"
                    : view.kind === "unlocked"
                      ? "Already unlocked"
                      : "Application access"}
              </span>
              <ApplicationAction view={view} act={act} />
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
