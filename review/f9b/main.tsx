import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Mail, Check } from "lucide-react";

import google from "./google.svg";
import "./style.css";
const params = new URLSearchParams(location.search);
const states = [
  "default",
  "verification",
  "invalid-code",
  "recovery",
  "reset",
  "pending",
  "invalid-credentials",
  "network-error",
  "existing-account",
  "success",
];
const viewer =
  window.frameElement?.id === "virtual-desktop" &&
  window.parent.location.pathname === "/f9c/desktop/";
const wide = matchMedia(
  viewer
    ? "(min-width:1000px)"
    : "(min-width: 1000px) and (min-height: 560px) and (hover:hover) and (pointer:fine)",
);
function App() {
  const [mode, setMode] = useState(
      params.get("mode") === "signup" ? "signup" : "signin",
    ),
    [state, setState] = useState(
      states.find((s) => s === params.get("state")) ?? "default",
    ),
    [desktop, setDesktop] = useState(() => wide.matches),
    [still, setStill] = useState(params.has("still")),
    panel = useRef<HTMLDivElement>(null),
    api = useRef<import("./scene.js").Scene | null>(null),
    entered = useRef(false),
    [show, setShow] = useState<Record<string, boolean>>({}),
    [notice, setNotice] = useState("");
  const signup = mode === "signup",
    code = ["verification", "invalid-code"].includes(state),
    recovery = state === "recovery",
    reset = state === "reset",
    success = state === "success",
    pending = state === "pending";
  const stage =
    state === "default" ? mode : signup && success ? "created" : state;
  const latest = useRef({ stage, still });
  latest.current = { stage, still };
  useEffect(() => {
    const size = () => setDesktop(wide.matches);
    wide.addEventListener("change", size);
    return () => wide.removeEventListener("change", size);
  }, []);
  useEffect(() => {
    if (!desktop) return;
    let gone = false;
    import("./scene.js")
      .then(({ mount }) => {
        if (gone) return;
        api.current = mount(
          panel.current!,
          latest.current,
          entered.current,
          document.activeElement?.matches("[data-private]") ?? false,
        );
        entered.current = true;
      })
      .catch(() => {});
    return () => {
      gone = true;
      api.current?.dispose();
      api.current = null;
    };
  }, [desktop]);
  useEffect(() => api.current?.stage(stage), [stage]);
  useEffect(() => api.current?.motion(still), [still]);
  useEffect(() => {
    if (!viewer) return;
    function command(e: Event) {
      const cmd = (e as CustomEvent<string>).detail;
      if (cmd === "signin" || cmd === "signup") {
        change(cmd);
        return;
      }
      if (cmd === "release") {
        (document.activeElement as HTMLElement)?.blur();
        return;
      }
      if (cmd === "privacy") {
        document
          .querySelector<HTMLInputElement>("[data-private]")
          ?.focus({ preventScroll: true });
        return;
      }
      if (cmd === "open") {
        document
          .querySelector<HTMLInputElement>("[name=email]")
          ?.focus({ preventScroll: true });
        return;
      }
      if (cmd === "sample") {
        const field =
          document.querySelector<HTMLInputElement>("[name=givenName]");
        if (field) {
          field.focus({ preventScroll: true });
          field.value = "Preetham";
          field.dispatchEvent(new Event("input", { bubbles: true }));
        }
        return;
      }
      api.current?.demo(["replay", "name", "chat"].indexOf(cmd));
    }
    window.addEventListener("review", command);
    return () => window.removeEventListener("review", command);
  }, []);
  function change(nextMode: string, nextState = "default") {
    setMode(nextMode);
    setState(nextState);
    setShow({});
    setNotice("");
    history.replaceState({}, "", `?mode=${nextMode}&state=${nextState}`);
  }
  const title = recovery ? (
    "Reset your password"
  ) : reset ? (
    "Choose a new password"
  ) : code ? (
    "Check your email"
  ) : success ? (
    "Ready for your next move"
  ) : signup ? (
    <>
      Your next chapter <em>starts here.</em>
    </>
  ) : (
    <>
      Welcome <em>back.</em>
    </>
  );
  const error =
    state === "invalid-credentials"
      ? "Those details don’t match. Check your email and password, or reset your password."
      : state === "invalid-code"
        ? "That code is invalid or has expired. Request a new code and try again."
        : state === "network-error"
          ? "We couldn’t connect. Please try again."
          : state === "existing-account"
            ? "An account already exists. Sign in to continue."
            : "";
  function previewAction() {
    setNotice(
      "Design preview only. No credentials were read or sent, and no account or session changed.",
    );
  }
  function password(label: string, name: string, confirm = false) {
    const visible = Boolean(show[name]);
    return (
      <label className="field">
        <span className="caption">
          <span>{label}</span>
          {!confirm && (signup || reset) && (
            <small id="password-help">At least 15 characters</small>
          )}
        </span>
        <div className="password-wrap">
          <input
            readOnly={viewer}
            id={name}
            name={name}
            minLength={signup || reset ? 15 : undefined}
            required
            type={visible ? "text" : "password"}
            autoComplete={signup || reset ? "new-password" : "current-password"}
            data-private=""
            onFocus={() => api.current?.privacy(true)}
            onBlur={() => api.current?.privacy(false)}
            aria-invalid={state === "invalid-credentials"}
            aria-describedby={
              error
                ? "form-error"
                : signup || reset
                  ? "password-help"
                  : undefined
            }
          />
          <button
            type="button"
            className="visibility"
            aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
            aria-pressed={visible}
            onClick={() => setShow((s) => ({ ...s, [name]: !s[name] }))}
          >
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </label>
    );
  }
  return (
    <>
      <details className="review-tools" hidden={viewer || !params.has("tools")}>
        <summary>F9C · Preview controls · Sample data only</summary>
        <div>
          <a href="../">Gallery and audit</a>
          <label>
            Page
            <select
              aria-label="Preview page"
              value={mode}
              onChange={(e) => change(e.target.value)}
            >
              <option value="signin">Sign in</option>
              <option value="signup">Sign up</option>
            </select>
          </label>
          <label>
            State
            <select
              aria-label="Preview state"
              value={state}
              onChange={(e) => {
                change(mode, e.target.value);
                setNotice("");
              }}
            >
              {states.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {desktop && (
            <>
              <button onClick={() => setStill(!still)}>
                {still ? "Enable motion" : "Reduced motion"}
              </button>
              {["Replay entrance", "Name sample", "Conversation"].map(
                (x, i) => (
                  <button key={x} onClick={() => api.current?.demo(i)}>
                    {x}
                  </button>
                ),
              )}
            </>
          )}
          <p>
            Presentation only. Google is enabled in public Clerk metadata; no
            provider flow is connected here. Verification/success states are
            controlled illustrations, not authentication results. Do not enter
            real credentials.
          </p>
        </div>
      </details>
      <main className="auth-review">
        <div className={"composition" + (desktop ? " split" : "")}>
          {desktop && (
            <aside className="meadow" key="scene">
              <div ref={panel} className="stage" />
            </aside>
          )}
          <section
            key="panel"
            className="auth-panel"
            aria-labelledby="form-heading"
          >
            <header className="identity">
              <a
                href="/"
                className="brand"
                aria-label="CareerRadar home"
                onClick={(e) => {
                  e.preventDefault();
                  previewAction();
                }}
              >
                <img src="/hero/logo.png" width="28" height="28" alt="" />
                <span>
                  career<span>radar</span>
                </span>
              </a>
              <a
                className="back"
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  previewAction();
                }}
              >
                <ArrowLeft size={16} />
                Back to CareerRadar
              </a>
            </header>
            <header className="form-intro">
              <h1 id="form-heading">{title}</h1>
              <p>
                {code
                  ? "Enter your email verification code."
                  : recovery
                    ? "We’ll send a code to help you reset your password."
                    : reset
                      ? "Use your reset code to choose a new password."
                      : success
                        ? "Provider-confirmed transition — controlled preview."
                        : signup
                          ? "Discover companies, explore roles and find your next opportunity."
                          : "Your next opportunity is waiting."}
              </p>
            </header>
            {success ? (
              <div className="transition-state" role="status">
                <Check size={22} />
                <p>
                  This illustrates the confirmed state only. No sign-in
                  occurred.
                </p>
                <button className="primary" onClick={previewAction}>
                  Continue <ArrowRight size={17} />
                </button>
                <button className="text-link" onClick={() => change(mode)}>
                  Back to preview
                </button>
              </div>
            ) : (
              <>
                {!code && !recovery && !reset ? (
                  <>
                    <button
                      className="google"
                      type="button"
                      onClick={previewAction}
                    >
                      <img src={google} alt="" width="20" height="20" />
                      Continue with Google
                    </button>
                    <div className="divider">
                      <span>or use email</span>
                    </div>
                  </>
                ) : null}
                <form
                  key={
                    reset
                      ? "reset"
                      : code
                        ? "verification"
                        : recovery
                          ? "recovery"
                          : mode
                  }
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    previewAction();
                  }}

                  aria-busy={pending}
                >
                  {error ? (
                    <div className="message error" id="form-error" role="alert">
                      {error}
                      {state === "existing-account" ? (
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => change("signin")}
                        >
                          Sign in
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  {signup && !code && !recovery && !reset ? (
                    <label className="field">
                      <span>First name</span>
                      <input
                        name="givenName"
                        readOnly={viewer}
                        required
                        autoComplete="given-name"
                        onFocus={() => api.current?.event("name")}
                        onInput={(e) => {
                          const field = e.currentTarget;
                          api.current?.typing(
                            () => field.value,
                            (e.nativeEvent as InputEvent).isComposing,
                          );
                        }}
                        onCompositionEnd={(e) => {
                          const field = e.currentTarget;
                          api.current?.typing(() => field.value, false);
                        }}
                        onBlur={(e) =>
                          api.current?.completed(e.currentTarget.value)
                        }
                      />
                    </label>
                  ) : null}
                  {!code && !reset ? (
                    <label className="field">
                      <span>Email address</span>
                      <input
                        name="email"
                        readOnly={viewer}
                        required
                        type="email"
                        autoComplete="username"
                        spellCheck={false}
                        onFocus={() => api.current?.event("email")}
                        aria-invalid={state === "invalid-credentials"}
                        aria-describedby={error ? "form-error" : undefined}
                      />
                    </label>
                  ) : null}
                  {code || reset ? (
                    <label className="field">
                      <span>Verification code</span>
                      <input
                        name="verificationCode"
                        required
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={8}

                        aria-invalid={state === "invalid-code"}
                        aria-describedby={
                          state === "invalid-code" ? "form-error" : undefined
                        }
                      />
                    </label>
                  ) : null}
                  {!code && !recovery ? (
                    <>
                      {password(
                        reset ? "New password" : "Password",
                        "password",
                      )}
                      {signup || reset
                        ? password("Confirm password", "confirmPassword", true)
                        : null}
                    </>
                  ) : null}
                  {!signup && !code && !recovery && !reset ? (
                    <button
                      type="button"
                      className="forgot"
                      onClick={() => setState("recovery")}
                    >
                      Forgot password?
                    </button>
                  ) : null}
                  {signup && !code && !recovery && !reset ? (
                    <label className="terms">
                      <input type="checkbox" name="terms" required />
                      <span>
                        I accept the{" "}
                        <a
                          href="/terms"
                          onClick={(e) => {
                            e.preventDefault();
                            setNotice(
                              "Existing destination: /terms. No real navigation in this review.",
                            );
                          }}
                        >
                          Terms of Service
                        </a>{" "}
                        and{" "}
                        <a
                          href="/privacy"
                          onClick={(e) => {
                            e.preventDefault();
                            setNotice(
                              "Existing destination: /privacy. No real navigation in this review.",
                            );
                          }}
                        >
                          Privacy Policy
                        </a>
                        .
                      </span>
                    </label>
                  ) : null}
                  <div id="provider-protection-slot" aria-hidden="true" />
                  <button className="primary" type="submit" disabled={pending}>
                    {pending
                      ? "Working…"
                      : code
                        ? "Verify and continue"
                        : recovery
                          ? "Send reset code"
                          : reset
                            ? "Update password"
                            : signup
                              ? "Create account"
                              : "Sign in"}
                    <ArrowRight size={17} />
                  </button>
                  {code ? (
                    <button
                      type="button"
                      className="secondary"
                      onClick={previewAction}
                    >
                      Resend code
                    </button>
                  ) : null}
                </form>
                <p className="switch">
                  {code || recovery || reset ? (
                    <button className="text-link" onClick={() => change(mode)}>
                      Back to {signup ? "sign up" : "sign in"}
                    </button>
                  ) : (
                    <>
                      {signup
                        ? "Already have an account?"
                        : "New to CareerRadar?"}{" "}
                      <button
                        className="text-link"
                        onClick={() => change(signup ? "signin" : "signup")}
                      >
                        {signup ? "Sign in" : "Create an account"}
                      </button>
                    </>
                  )}
                </p>
              </>
            )}
            {notice ? (
              <p className="preview-notice" role="status">
                {notice}
              </p>
            ) : null}
            {code && (
              <p className="fine-print">Check your inbox, including spam.</p>
            )}

            {!viewer && !params.has("tools") && (
              <small className="disclaimer">
                Design preview · Use sample data only
              </small>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
