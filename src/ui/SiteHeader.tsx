import { useEffect, useId, useRef, useState } from "react";
import {
  UserRound,
  ChevronDown,
  Settings,
  CreditCard,
  Tag,
  LogOut,
  LogIn,
} from "lucide-react";
import {
  getAuthSnapshot,
  getCachedAuthSnapshot,
  isCurrentAuthSnapshot,
  subscribeToAuthChanges,
  signOut,
  StaleAuthSnapshotError,
  type AuthSnapshot,
} from "../services/auth.js";
import { useAuthReady } from "./ClerkRoot.js";
import "./siteHeader.css";
import "./jobsNavigation.css";
export function useSiteAccount() {
  const ready = useAuthReady();
  const [snapshot, setSnapshot] = useState<AuthSnapshot | null>(() =>
    getCachedAuthSnapshot(),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    setLoading(true);
    setError("");
    const apply = (next: AuthSnapshot) => {
      if (active && isCurrentAuthSnapshot(next)) {
        setSnapshot(next);
        setLoading(false);
        setError("");
      }
    };
    const read = (attempt = 0) => {
      void getAuthSnapshot()
        .then((next) => {
          if (!active) return;
          if (!isCurrentAuthSnapshot(next)) throw new StaleAuthSnapshotError();
          apply(next);
        })
        .catch((err) => {
          if (active) {
            // Initial Clerk hydration or a transient mapping request may race a
            // route refresh. Retry once, keeping the same verified identity path.
            if (attempt === 0) {
              read(1);
              return;
            }
            console.warn(
              "CareerRadar account loading failed:",
              err instanceof Error ? err.message : "Unknown error",
            );
            setLoading(false);
            setError("Account information could not be loaded. Please retry.");
          }
        });
    };
    read();
    const unsubscribe = subscribeToAuthChanges(apply, () => {
      if (active) {
        setSnapshot(null);
        setLoading(true);
        read();
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [ready, revision]);
  return {
    snapshot,
    userId:
      snapshot && isCurrentAuthSnapshot(snapshot)
        ? (snapshot.session?.user.id ?? null)
        : null,
    loading,
    error,
    retry: () => setRevision((value) => value + 1),
  };
}
export type SiteAccount = ReturnType<typeof useSiteAccount>;
/** Shared product navigation. The landing page owns a separate navbar. */
export function ProductNavigation({
  path,
  account,
  onSignOut,
  busy = false,
}: {
  path: string;
  account: SiteAccount;
  onSignOut: () => void | Promise<void>;
  busy?: boolean;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const [expanded, setExpanded] = useState(false);
  const panelId = "product-account-" + useId();
  const close = (restore = false) => {
    if (menu.current) menu.current.open = false;
    setExpanded(false);
    if (restore) menu.current?.querySelector("summary")?.focus();
  };
  useEffect(() => {
    close();
  }, [path]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (
        menu.current?.open &&
        event.target instanceof Node &&
        !menu.current.contains(event.target)
      )
        close(true);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  const companies =
    path.startsWith("/companies") ||
    (path.startsWith("/jobs/") && path.split("/").length >= 5);
  const jobs =
    !companies &&
    (path === "/jobs" || path === "/explore" || path.startsWith("/jobs/"));
  const guest = !account.userId && !account.loading && !account.error;
  const links = account.userId
    ? ([
        ["/profile", "Profile", UserRound],
        ["/settings", "Settings", Settings],
        ["/settings#settings-subscription", "Subscription", CreditCard],
        ["/pricing", "Pricing", Tag],
      ] as const)
    : guest
      ? ([
          ["/login", "Sign in", LogIn],
          ["/pricing", "Pricing", Tag],
        ] as const)
      : ([["/pricing", "Pricing", Tag]] as const);
  return (
    <header
      className="sf-header cr-site-navbar product-navbar jobs-product-navbar"
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("a"))
          close();
      }}
    >
      <a
        className="auth-logo"
        href="/jobs"
        aria-label="CareerRadar — jobs, back to top"
        onClick={(event) => {
          if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          )
            return;
          if (window.location.pathname === "/jobs") {
            event.preventDefault();
            event.stopPropagation();
            close();
            window.scrollTo({
              top: 0,
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                .matches
                ? "instant"
                : "smooth",
            });
          }
        }}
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
        <span className="cr-navbar-wordmark">
          career<span>radar</span>
        </span>
      </a>
      <nav className="cr-market-tabs" aria-label="Explore CareerRadar">
        <a href="/jobs" aria-current={jobs ? "page" : undefined}>
          Jobs
        </a>
        <a href="/companies" aria-current={companies ? "page" : undefined}>
          Companies
        </a>
      </nav>
      <details
        ref={menu}
        className="product-account"
        onToggle={(event) => setExpanded(event.currentTarget.open)}
        onBlur={(event) => {
          if (
            event.relatedTarget instanceof Node &&
            !event.currentTarget.contains(event.relatedTarget)
          )
            close();
        }}
        onKeyDown={(event) => {
          const items = [
            ...event.currentTarget.querySelectorAll<
              HTMLAnchorElement | HTMLButtonElement
            >(
              ".product-account-panel a,.product-account-panel button:not(:disabled)",
            ),
          ];
          if (event.key === "Escape") {
            event.preventDefault();
            close(true);
            return;
          }
          if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key))
            return;
          const summary = event.currentTarget.querySelector("summary");
          if (event.target === summary && ["Home", "End"].includes(event.key))
            return;
          event.preventDefault();
          event.currentTarget.open = true;
          setExpanded(true);
          const index = items.indexOf(
            document.activeElement as HTMLAnchorElement,
          );
          const next =
            event.key === "Home"
              ? 0
              : event.key === "End"
                ? items.length - 1
                : index < 0
                  ? event.key === "ArrowUp"
                    ? items.length - 1
                    : 0
                  : (index +
                      (event.key === "ArrowUp" ? -1 : 1) +
                      items.length) %
                    items.length;
          items[next]?.focus();
        }}
      >
        <summary
          aria-label={
            account.userId
              ? "Profile menu"
              : guest
                ? "Sign in and pricing"
                : "Account options"
          }
          aria-expanded={expanded}
          aria-controls={panelId}
        >
          <UserRound size={18} aria-hidden="true" />
          <span>
            {account.userId ? "Profile" : guest ? "Sign in" : "Account"}
          </span>
          <ChevronDown
            className="product-account-chevron"
            size={14}
            aria-hidden="true"
          />
        </summary>
        <div
          id={panelId}
          className="product-account-panel"
          aria-label="Account destinations"
        >
          {account.loading && !account.userId ? (
            <p role="status">Checking account…</p>
          ) : null}
          {account.error && !account.userId ? (
            <>
              <p role="alert">Account unavailable.</p>
              <button onClick={account.retry}>Retry account</button>
            </>
          ) : null}
          {links.map(([href, label, Icon]) => (
            <a href={href} key={href}>
              <Icon size={16} aria-hidden="true" />
              {label}
            </a>
          ))}
          {account.userId ? (
            <button disabled={busy} onClick={() => void onSignOut()}>
              <LogOut size={16} aria-hidden="true" />
              {busy ? "Signing out…" : "Sign out"}
            </button>
          ) : null}
        </div>
      </details>
    </header>
  );
}
export function SiteHeader({
  navigate,
  path,
}: {
  navigate: (path: string) => void;
  path: string;
}) {
  const account = useSiteAccount();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const logout = async () => {
    setBusy(true);
    setError("");
    try {
      await signOut();
      navigate("/");
    } catch {
      setError("Could not sign out. Please retry.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <ProductNavigation
        path={path}
        account={account}
        onSignOut={logout}
        busy={busy}
      />
      {error ? (
        <p className="cr-error sf-header-error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
