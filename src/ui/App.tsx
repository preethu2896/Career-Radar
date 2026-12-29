import { mountHero } from "./heroAnimation.js";
import "./hero.css";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Globe2,
  LineChart,
  Menu,
  Plus,
  ShieldCheck,
  X,
  Zap,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import handUrl from "../../hand.webp";
import { signOut } from "../services/auth.js";
import { parseCompanyProfilePath } from "../services/companyProfileUrls.js";
import {
  AuthCallbackRoute,
  AuthRoute,
  ForgotPasswordRoute,
  ResetPasswordRoute,
} from "./AuthFlows.js";
import { AuthReady } from "./ClerkRoot.js";
import { CompanyLogoMarquee } from "./CompanyLogoMarquee.js";
import { CareerWalkthrough, TrustAndAudienceSections } from "./HowItWorks.js";
import { LoadingSkeleton } from "./LoadingSkeleton.js";
import { PricingSection } from "./PricingSection.js";
import { PublicFooter } from "./PublicFooter.js";
import { SiteHeader, useSiteAccount } from "./SiteHeader.js";
import "./auditPolish.css";

const AssistantSetup = lazy(() =>
  import("./AssistantConnections.js").then((module) => ({
    default: module.AssistantSetup,
  })),
);
const AssistantApproval = lazy(() =>
  import("./AssistantConnections.js").then((module) => ({
    default: module.AssistantApproval,
  })),
);
const InformationPage = lazy(() =>
  import("./InformationPages.js").then((module) => ({
    default: module.InformationPage,
  })),
);
const LegalPage = lazy(() =>
  import("./LegalPages.js").then((module) => ({ default: module.LegalPage })),
);
const DiscoveryRoute = lazy(() =>
  import("./Discovery.js").then((module) => ({
    default: module.DiscoveryRoute,
  })),
);
const SettingsRoute = lazy(() =>
  import("./Settings.js").then((module) => ({ default: module.SettingsRoute })),
);
const ProfileSettingsRoute = lazy(() =>
  import("./ProfileSettings.js").then((module) => ({
    default: module.ProfileSettingsRoute,
  })),
);

const faqItems = [
  {
    question: "What exactly is Career Radar?",
    answer:
      "Career Radar helps you discover companies you might otherwise overlook, explore relevant career opportunities, and understand the evidence behind each recommendation. The goal is to help you make more informed career decisions—not simply show you another endless list of jobs.",
  },
  {
    question: "How is Career Radar different from a traditional job board?",
    answer:
      "Traditional job boards focus primarily on listing vacancies. Career Radar takes a company-first approach, helping you explore employers, understand their career pages and available role information, and find roles aligned with your interests.",
  },
  {
    question: "How do you know whether a company is relevant to me?",
    answer:
      "Career Radar can use your career interests, preferred roles, skills, location preferences, and available company or role information to help you explore relevant opportunities. Recommendations should explain the available evidence, and missing or unverified information should be clearly identified rather than guessed.",
  },
  {
    question: "Are the companies and career opportunities verified?",
    answer:
      "We prioritize official company websites and official career pages, along with recognized applicant-tracking systems where available. Some information may be incomplete or inaccessible. Career Radar should distinguish verified information from partial verification and unknown details, and link you to the original source whenever possible.",
  },
  {
    question: "Does Career Radar apply for jobs on my behalf?",
    answer:
      "Career Radar is designed to help you discover companies, understand career signals, and organize opportunities worth exploring. It is not intended to submit applications automatically in the initial experience. You remain in control of whether and when you apply.",
  },
  {
    question:
      "Is Career Radar useful for both freshers and experienced professionals?",
    answer:
      "Yes. Career Radar is intended for both freshers and experienced professionals. The discovery experience can adapt to your career stage, interests, skills, preferred locations, and the kinds of opportunities you want to explore.",
  },
];

function CareerFaqSection() {
  const [openIndex, setOpenIndex] = useState(0);

  return (
    <section id="signals" className="career-faq-section">
      <div className="career-faq-intro">
        <h2>Questions worth asking.</h2>
        <p>
          Career decisions deserve more than guesswork. Here’s how Career Radar
          helps you discover companies, understand the evidence, and stay in
          control of your next move.
        </p>
      </div>
      <div className="career-faq-list">
        {faqItems.map((item, index) => {
          const isOpen = openIndex === index;
          const answerId = `career-faq-answer-${index}`;
          const questionId = `career-faq-question-${index}`;
          return (
            <article
              className={`career-faq-item ${isOpen ? "is-open" : ""}`}
              key={item.question}
            >
              <h3>
                <button
                  id={questionId}
                  className="career-faq-question"
                  type="button"
                  aria-controls={answerId}
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? -1 : index)}
                >
                  <span>{item.question}</span>
                  <span className="career-faq-icon" aria-hidden="true">
                    {isOpen ? <X size={17} /> : <Plus size={17} />}
                  </span>
                </button>
              </h3>
              <div
                id={answerId}
                className="career-faq-answer-wrap"
                role="region"
                aria-labelledby={questionId}
                aria-hidden={!isOpen}
              >
                <div className="career-faq-answer">
                  <p>{item.answer}</p>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <p className="career-faq-contact">
        Still curious about Career Radar?{" "}
        <a href="#how-it-works">Explore how it works.</a>
      </p>
    </section>
  );
}

function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className={`brand ${light ? "brand-light" : ""}`}>
      <span className="brand-dot" />
      career<span>radar</span>
    </div>
  );
}

const landingLinks = [
  ["/companies", "Companies"],
  ["#how-it-works", "How it works"],
  ["/pricing", "Pricing"],
  ["/about#what-we-do", "Our approach"],
] as const;

function Landing({
  onEnter,
  onLogin,
  onSignUp,
  showNavigation = false,
}: {
  onEnter: () => void;
  onLogin: () => void;
  onSignUp: () => void;
  showNavigation?: boolean;
}) {
  const landingAccount = useSiteAccount();
  const [logoutBusy, setLogoutBusy] = useState(false),
    [logoutError, setLogoutError] = useState("");
  const logout = async () => {
    setLogoutBusy(true);
    setLogoutError("");
    try {
      await signOut();
    } catch {
      setLogoutError("Could not sign out. Please retry.");
    } finally {
      setLogoutBusy(false);
    }
  };
  const heroRef = useRef<HTMLElement>(null);
  useEffect(() => heroRef.current ? mountHero(heroRef.current, handUrl) : undefined, []);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const profile = useRef<HTMLDetailsElement>(null);
  const [inGuide, setInGuide] = useState(
    () => window.location.hash === "#how-it-works",
  );
  const [landingNavHidden, setLandingNavHidden] = useState(false);

  useEffect(() => {
    if (!showNavigation) return;
    let previousY = Math.max(0, window.scrollY),
      movement = 0,
      direction = 0;
    let frame: number | undefined;
    const update = () => {
      frame = undefined;
      const y = Math.max(
        0,
        Math.min(
          window.scrollY,
          document.documentElement.scrollHeight - window.innerHeight,
        ),
      );
      const delta = y - previousY;
      previousY = y;
      if (
        y < 80 ||
        mobileNavOpen ||
        profile.current?.open ||
        nav.current?.querySelector(":focus-visible")
      ) {
        movement = 0;
        direction = 0;
        setLandingNavHidden(false);
        return;
      }
      if (!delta) return;
      const nextDirection = delta > 0 ? 1 : -1;
      if (nextDirection !== direction) movement = 0;
      direction = nextDirection;
      movement += delta;
      if (Math.abs(movement) >= 8) {
        setLandingNavHidden(direction > 0);
        movement = 0;
      }
    };
    const onScroll = () => {
      if (frame === undefined) frame = window.requestAnimationFrame(update);
    };
    if (mobileNavOpen) setLandingNavHidden(false);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, [showNavigation, mobileNavOpen]);

  useEffect(() => {
    const compact = window.matchMedia("(max-width: 875px)");
    const close = () => {
      setMobileNavOpen(false);
      if (profile.current) profile.current.open = false;
    };
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !nav.current?.contains(event.target))
        close();
    };
    const updateHash = () =>
      setInGuide(window.location.hash === "#how-it-works");
    compact.addEventListener("change", close);
    window.addEventListener("hashchange", updateHash);
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      compact.removeEventListener("change", close);
      window.removeEventListener("hashchange", updateHash);
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, []);

  const links = landingLinks.map(([href, label]) => (
    <a
      key={href}
      href={href}
      aria-current={
        href === "#how-it-works" && inGuide ? "location" : undefined
      }
      onClick={() => setMobileNavOpen(false)}
    >
      {label}
      <ArrowRight size={18} aria-hidden="true" />
    </a>
  ));
  const accountLinks = (
    <>
      <a href="/profile">Profile</a>
      <a href="/settings">Settings</a>
      <a href="/settings#settings-subscription">Subscription</a>
      <button disabled={logoutBusy} onClick={() => void logout()}>
        {logoutBusy ? "Signing out…" : "Sign out"}
      </button>
      {logoutError && (
        <p className="cr-error" role="alert">
          {logoutError}
        </p>
      )}
    </>
  );
  const signIn = landingAccount.loading ? (
    <span
      className="cr-account-pending"
      role="status"
      aria-label="Loading account"
    />
  ) : landingAccount.error ? (
    <button className="text-button" onClick={landingAccount.retry}>
      Retry account
    </button>
  ) : (
    <button className="text-button" onClick={onLogin}>
      Sign in <ArrowUpRight size={18} aria-hidden="true" />
    </button>
  );

  return (
    <div id="top" className="landing">
      {showNavigation ? (
        <nav
          ref={nav}
          aria-label="Main navigation"
          className={
            "landing-nav" + (landingNavHidden ? " is-scroll-hidden" : "")
          }
          aria-hidden={landingNavHidden}
          onFocusCapture={() => setLandingNavHidden(false)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            if (mobileNavOpen) {
              setMobileNavOpen(false);
              toggle.current?.focus();
            } else if (profile.current?.open) {
              profile.current.open = false;
              profile.current.querySelector("summary")?.focus();
            }
          }}
        >
          <a
            className="brand-home"
            href="/"
            aria-label="CareerRadar home"
            onClick={() => {
              setMobileNavOpen(false);
              if (profile.current) profile.current.open = false;
            }}
            aria-current="page"
          >
            <img
              className="cr-navbar-mark"
              src="/hero/logo.png"
              width={28}
              height={28}
              alt=""
              aria-hidden="true"
              decoding="async"
            />
            <Logo />
          </a>
          <div className="landing-links">{links}</div>
          <div className="landing-actions">
            <div className="landing-account">
              {landingAccount.userId ? (
                <details ref={profile} className="sf-account-menu">
                  <summary aria-label="Profile menu">Profile</summary>
                  <div>{accountLinks}</div>
                </details>
              ) : (
                signIn
              )}
            </div>
            <a className="nav-cta" href="/jobs">
              <span>Explore </span>jobs{" "}
              <ArrowRight size={18} aria-hidden="true" />
            </a>
            <button
              ref={toggle}
              className="mobile-menu"
              aria-label={
                mobileNavOpen ? "Close navigation" : "Open navigation"
              }
              aria-expanded={mobileNavOpen}
              aria-controls={mobileNavOpen ? "landing-menu" : undefined}
              onClick={() => setMobileNavOpen((open) => !open)}
            >
              {mobileNavOpen ? (
                <X size={22} aria-hidden="true" />
              ) : (
                <Menu size={24} aria-hidden="true" />
              )}
            </button>
          </div>
          {mobileNavOpen && (
            <div id="landing-menu" className="mobile-nav-panel">
              {links}
              {landingAccount.userId ? accountLinks : signIn}
            </div>
          )}
        </nav>
      ) : null}

      <main className="career-landing-content">
        {new URLSearchParams(window.location.search).get("account-deleted") ===
        "1" ? (
          <p className="cr-deletion-success" role="status">
            Your CareerRadar account and private data have been deleted.
          </p>
        ) : null}
        <section id="scene" className="hero" ref={heroRef}>
          <div className="hero-copy">
            <div className="kicker">
              <span className="kicker-line" />
              BUILT FOR THE NEXT MOVE
            </div>
            <h1>
              Find the signal
              <br />
              behind the <em>job.</em>
            </h1>
            <p className="hero-sub">
              Career Radar helps you discover the companies you would not find
              by searching harder—then shows you exactly why they are worth your
              attention.
            </p>
            <div className="hero-actions">
              <button className="primary-button" onClick={onSignUp}>
                Explore your market <ArrowRight size={17} />
              </button>
              <span className="hero-note">
                <ShieldCheck size={15} /> No application required
              </span>
            </div>
          </div>
          <div
            className="hero-art"
            aria-label="Illustration of a career signal map"
          >
            <div className="hero-sun" />
            <div className="hero-ring ring-a" />
            <div className="hero-ring ring-b" />
            <div className="hero-card card-top">
              <span className="mini-spark">
                <Zap size={13} />
              </span>
              <div>
                <b>New signal</b>
                <small>Sarvam AI · 2 hrs ago</small>
              </div>
              <span className="signal-dot" />
            </div>
            <div className="hero-card card-main">
              <div className="card-main-top">
                <span
                  className="company-mark"
                  style={{ background: "#4aa79b" }}
                >
                  S
                </span>
                <div>
                  <b>Sarvam AI</b>
                  <small>Language intelligence · Bengaluru</small>
                </div>
                <span className="fit-score">81%</span>
              </div>
              <div className="fit-bar">
                <span style={{ width: "81%" }} />
              </div>
              <div className="fit-reasons">
                <span>
                  <Check size={12} /> NLP
                </span>
                <span>
                  <Check size={12} /> Research
                </span>
                <span>
                  <Check size={12} /> City match
                </span>
              </div>
              <div className="card-source">
                <Globe2 size={12} /> Source checked today{" "}
                <ArrowRight size={12} />
              </div>
            </div>
            <div className="hero-card card-bottom">
              <div className="pulse-icon">
                <LineChart size={14} />
              </div>
              <div>
                <b>Career page changed</b>
                <small>Observed signal · 3 roles listed</small>
              </div>
              <span>↗</span>
            </div>
            <div className="hero-stamp">
              <span>evidence</span>
              <b>first</b>
            </div>
            <div className="hero-demo-label">
              <span className="live-dot" /> Illustrative product preview
            </div>
          </div>
        </section>
        <CompanyLogoMarquee />
        <CareerWalkthrough />
        <TrustAndAudienceSections onEnter={onEnter} />
        <PricingSection />
        <CareerFaqSection />
        <section className="career-final-cta">
          <div className="career-final-cta-inner">
            <span className="kicker">
              <span className="kicker-line" /> YOUR NEXT MOVE
            </span>
            <h2>
              Find the companies worth your <em>next move.</em>
            </h2>
            <p>Start exploring the companies that deserve a closer look.</p>
            <button className="primary-button" onClick={onSignUp}>
              Explore your market <ArrowRight size={16} />
            </button>
          </div>
          <div
            className="career-final-hand"

            aria-hidden="true"
          />
        </section>
      </main>
      <footer className="landing-footer">
        <div className="landing-footer-main">
          <div className="landing-footer-brand">
            <span className="landing-footer-kicker">
              CAREER INTELLIGENCE FOR THE CURIOUS
            </span>
            <h2>
              Find your <em>next move.</em>
            </h2>
            <p>
              Discover companies beyond the obvious, understand the signals
              behind their opportunities, and build a shortlist that reflects
              where you want your career to go.
            </p>
          </div>
          <nav className="landing-footer-column" aria-label="Product links">
            <h3>PRODUCT</h3>
            <a href="#how-it-works">How it works</a>
            <a href="/companies">Explore companies</a>
            <a href="#signals">Career signals</a>
          </nav>
          <nav className="landing-footer-column" aria-label="Explore links">
            <h3>EXPLORE</h3>
            <a href="/jobs?experience=internship">Internships</a>
            <button type="button" onClick={onEnter}>
              Browse opportunities
            </button>
            <a href="/jobs?location=Bengaluru">Jobs in Bengaluru</a>
            <a href="/jobs?query=software">Software jobs</a>
          </nav>
          <nav className="landing-footer-column" aria-label="Company links">
            <h3>COMPANY</h3>
            <a href="/about">About Career Radar</a>
            <a href="/help">Help / FAQ</a>
          </nav>
          <nav className="landing-footer-column" aria-label="Connect links">
            <h3>CONNECT</h3>
            <a href="/contact">Contact</a>
            <a href="#top">Back to top</a>
          </nav>
        </div>
        <div className="landing-footer-meta">
          <a href="/" className="brand-home" aria-label="Career Radar jobs">
            <Logo />
          </a>
          <span>Career intelligence for the curious.</span>
          <span>© 2026 Career Radar</span>
          <span>
            <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> ·{" "}
            <a href="/refund-policy">Refunds</a>
          </span>
        </div>
        <div className="landing-footer-wordmark" aria-hidden="true">
          careerradar
        </div>
      </footer>
    </div>
  );
}

function NotFoundRoute({
  navigate,
  onEnter,
}: {
  navigate: (path: string) => void;
  onEnter: () => void;
}) {
  return (
    <div className="not-found-page">
      <main className="not-found-content">
        <span className="kicker">
          <span className="kicker-line" /> SIGNAL LOST · 404
        </span>
        <h1>
          This page is <em>off our radar.</em>
        </h1>
        <p>
          The page you requested does not exist or may have moved. You can head
          back to the home page or explore the company discovery preview.
        </p>
        <div className="not-found-actions">
          <button
            type="button"
            className="primary-button"
            onClick={() => navigate("/")}
          >
            Back to home <ArrowRight size={16} />
          </button>
          <button
            type="button"
            className="not-found-preview-btn"
            onClick={onEnter}
          >
            Explore preview
          </button>
        </div>
      </main>
    </div>
  );
}

function usePageMetadata(path: string, entered: boolean) {
  useEffect(() => {
    let title = "Career Radar — Company-first career intelligence";
    let description =
      "Discover companies worth your next career move, explore verified career signals, and build a shortlist with evidence.";

    if (entered) {
      title = "Discover Companies | Career Radar";
      description =
        "Explore companies beyond standard job listings with verified career signals.";
    } else {
      switch (path) {
        case "/":
          title = "Career Radar — Find the signal behind the job";
          description =
            "Discover companies and opportunities for your next career move.";
          break;
        case "/jobs":
          title = "Jobs | Career Radar";
          description =
            "Explore sourced openings and requirements. Browse without an account; sign in to apply.";
          break;
        case "/about":
          title = "About Career Radar";
          description =
            "Our approach to finding companies and opportunities with evidence.";
          break;
        case "/help":
        case "/faq":
          title = "Help and FAQ | CareerRadar";
          description =
            "Help with finding jobs, apply unlocks and account access.";
          break;
        case "/contact":
          title = "Contact | CareerRadar";
          description =
            "CareerRadar support availability, account help and privacy controls.";
          break;
        case "/refund":
        case "/refund-policy":
          title = "Refund Policy | CareerRadar";
          description =
            "Current payment availability and future purchasing terms.";
          break;
        case "/companies":
          title = "Companies | Career Radar";
          description = "Explore company research and official career pages.";
          break;
        case "/refer":
          title = "Referrals — Coming soon | Career Radar";
          description =
            "Referrals are coming soon to CareerRadar. Explore jobs and companies today.";
          break;
        case "/pricing":
          title = "Pricing | Career Radar";
          description =
            "Free job discovery and application links, with Pro features planned.";
          break;
        case "/connect":
        case "/connect/approve":
          title = "Connect your assistant | CareerRadar";
          description =
            "Connect and manage an AI assistant with your CareerRadar account.";
          break;
        case "/settings":
          title = "Settings | CareerRadar";
          description =
            "Manage your sign-in, notification preferences and account.";
          break;
        case "/tracker":
          title = "Jobs | Career Radar";
          description =
            "Explore current roles and apply directly with employers.";
          break;
        case "/account":
          title = "Your account | Career Radar";
          description = "Your profile, private resume and membership.";
          break;
        case "/login":
          title = "Sign In | Career Radar";
          description =
            "Sign in to your Career Radar account to access job details and application links.";
          break;
        case "/signup":
          title = "Create Account | Career Radar";
          description =
            "Create your Career Radar account to discover verified companies and career opportunities.";
          break;
        case "/terms":
          title = "Terms of Service | Career Radar";
          description = "Current service terms and limitations.";
          break;
        case "/privacy":
          title = "Privacy Policy | Career Radar";
          description =
            "How Career Radar handles account, profile and resume information.";
          break;
        case "/forgot-password":
          title = "Forgot Password | Career Radar";
          description =
            "Request a secure password reset link for your Career Radar account.";
          break;
        case "/reset-password":
          title = "Reset Password | Career Radar";
          description =
            "Set a new secure password for your Career Radar account.";
          break;
        case "/auth/callback":
          title = "Authenticating | Career Radar";
          description = "Verifying your authentication credentials...";
          break;
        case "/onboarding":
          title = "Profile Setup | Career Radar";
          description =
            "Configure your career preferences, role focus, skills, and target locations.";
          break;
        case "/profile":
          title = "Your profile | Career Radar";
          description =
            "Edit your career direction, background and private resume.";
          break;
        case "/explore":
          title = "Explore opportunities | Career Radar";
          description =
            "Explore sourced openings and company research without creating an account.";
          break;
        case "/dashboard":
        case "/radar":
          title = "Your radar | Career Radar";
          description =
            "Explore relevant openings and apply on the employer site.";
          break;
        default:
          title = parseCompanyProfilePath(path)
            ? "Company details | Career Radar"
            : path.startsWith("/jobs/")
              ? "Role details | Career Radar"
              : path.startsWith("/companies/")
                ? "Company details | Career Radar"
                : "Page Not Found | Career Radar";
          description =
            "The requested page could not be found. Return to Career Radar home or explore the preview.";
          break;
      }
    }

    document.title = title;
    let metaDesc = document.querySelector('meta[name="description"]');
    if (!metaDesc) {
      metaDesc = document.createElement("meta");
      metaDesc.setAttribute("name", "description");
      document.head.appendChild(metaDesc);
    }
    metaDesc.setAttribute("content", description);
  }, [path, entered]);
}

export default function App() {
  const [entered, setEntered] = useState(false);
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const onPopState = () => {
      setEntered(false);
      setPath(window.location.pathname);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);
  const navigate = useCallback((nextPath: string) => {
    window.history.pushState({}, "", nextPath);
    setEntered(false);
    setPath(new URL(nextPath, window.location.origin).pathname);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    if (path === "/faq" || path === "/refund") {
      const destination = path === "/faq" ? "/help" : "/refund-policy";
      window.history.replaceState(
        {},
        "",
        destination + window.location.search + window.location.hash,
      );
      setPath(destination);
      return;
    }
    if (
      [
        "/tracker",
        "/applications",
        "/saved",
        "/watchlist",
        "/dashboard",
        "/radar",
      ].includes(path)
    ) {
      window.history.replaceState({}, "", "/jobs");
      setPath("/jobs");
      return;
    }
    if (path === "/account") {
      window.history.replaceState({}, "", "/profile");
      setPath("/profile");
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, [path]);

  // Keep ordinary internal links in the app so the same transition runs everywhere.
  useEffect(() => {
    const handleLink = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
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
      const url = new URL(anchor.href);
      if (
        url.origin !== window.location.origin ||
        url.hash ||
        url.pathname === "/auth/callback"
      )
        return;
      event.preventDefault();
      navigate(url.pathname + url.search);
    };
    document.addEventListener("click", handleLink);
    return () => document.removeEventListener("click", handleLink);
  }, [navigate]);

  usePageMetadata(path, entered);

  const pageKey = entered ? "app-shell" : path;
  const withoutSiteNavbar = [
    "/",
    "",
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
    "/auth/callback",
    "/onboarding",
  ].includes(path);

  let pageContent: React.ReactNode;
  if (path === "/terms" || path === "/privacy") {
    pageContent = <LegalPage kind={path === "/terms" ? "terms" : "privacy"} />;
  } else if (path === "/signup" || path === "/login") {
    pageContent = <AuthRoute path={path} navigate={navigate} />;
  } else if (path === "/forgot-password") {
    pageContent = <ForgotPasswordRoute navigate={navigate} />;
  } else if (path === "/reset-password") {
    pageContent = <ResetPasswordRoute navigate={navigate} />;
  } else if (path === "/auth/callback") {
    pageContent = <AuthCallbackRoute navigate={navigate} />;
  } else if (path === "/onboarding") {
    pageContent = <ProfileSettingsRoute navigate={navigate} welcome />;
  } else if (path === "/connect") {
    pageContent = <AssistantSetup />;
  } else if (path === "/connect/approve") {
    pageContent = <AssistantApproval />;
  } else if (path === "/settings") {
    pageContent = <SettingsRoute navigate={navigate} />;
  } else if (path === "/profile") {
    pageContent = <ProfileSettingsRoute navigate={navigate} />;
  } else if (path === "/account") {
    pageContent = <ProfileSettingsRoute navigate={navigate} />;
  } else if (path === "/dashboard" || path === "/radar") {
    pageContent = <DiscoveryRoute path="/jobs" navigate={navigate} />;
  } else if (
    [
      "/about",
      "/help",
      "/faq",
      "/contact",
      "/refund",
      "/refund-policy",
    ].includes(path)
  ) {
    pageContent = (
      <InformationPage
        kind={
          path === "/about"
            ? "about"
            : path === "/contact"
              ? "contact"
              : path === "/refund" || path === "/refund-policy"
                ? "refund"
                : "help"
        }
      />
    );
  } else if (path === "/" || path === "") {
    pageContent = (
      <Landing
        showNavigation={path === "/" || path === ""}
        onEnter={() => navigate("/jobs")}
        onLogin={() => navigate("/login")}
        onSignUp={() => navigate("/jobs")}
      />
    );
  } else if (
    [
      "/",
      "",
      "/jobs",
      "/explore",
      "/companies",
      "/refer",
      "/pricing",
      "/account",
    ].includes(path) ||
    path.startsWith("/jobs/") ||
    path.startsWith("/companies/")
  ) {
    pageContent = (
      <DiscoveryRoute
        key={path}
        path={path === "/explore" ? "/jobs" : path}
        navigate={navigate}
      />
    );
  } else {
    pageContent = (
      <NotFoundRoute navigate={navigate} onEnter={() => navigate("/")} />
    );
  }

  return (
    <div
      className={
        "cr-site-shell" +
        (withoutSiteNavbar ? " cr-no-site-navbar" : "") +
        (!withoutSiteNavbar ? " cr-product-type" : "")
      }
    >
      {!withoutSiteNavbar ? (
        <SiteHeader navigate={navigate} path={path} />
      ) : null}
      <div key={pageKey} className="page-transition">
        <Suspense
          fallback={
            <main className="cr-loading">
              <LoadingSkeleton label="Loading page" rows={5} />
            </main>
          }
        >
          {[
            "/login",
            "/signup",
            "/forgot-password",
            "/reset-password",
            "/auth/callback",
            "/onboarding",
            "/profile",
            "/account",
            "/settings",
            "/dashboard",
            "/radar",
            "/connect/approve",
          ].includes(path) ? (
            <AuthReady>{pageContent}</AuthReady>
          ) : (
            pageContent
          )}
        </Suspense>
      </div>
      {!withoutSiteNavbar ? <PublicFooter /> : null}
    </div>
  );
}
