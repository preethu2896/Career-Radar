import { useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  Check,
  RotateCcw,
} from "lucide-react";
import { LoadingSkeleton } from "../../src/ui/LoadingSkeleton";
import { Button, DialogAction, Hint } from "../../src/ui/foundations/Controls";
import "../../src/ui/foundations/foundations.css";
import "./review.css";

const colours = {
  deep: "#15372f",
  "deep-2": "#204c40",
  ink: "#202722",
  muted: "#69716b",
  paper: "#f4f1e8",
  surface: "#faf9f4",
  line: "#dedfd5",
  lime: "#c8f269",
  coral: "#ef715f",
};
const topics = [
  "Brand",
  "Actions",
  "Fields",
  "Discovery",
  "Surfaces",
  "Feedback",
];
function Review() {
  const [offline, sayOffline] = useState("");
  const [busy, setBusy] = useState(false),
    [query, setQuery] = useState(""),
    [message, say] = useState(""),
    [invalid, validate] = useState(false),
    [remote, setRemote] = useState(false),
    [page, setPage] = useState(0),
    [receipt, setReceipt] = useState("");
  function action(text: string) {
    setReceipt(text);
  }
  return (
    <main className="cr-kit">
      <header className="kit-wrap">
        <strong>CareerRadar</strong>
        <span>Private review · F1B</span>
      </header>
      <div className="kit-wrap">
        <div className="intro">
          <div>
            <h1>
              Design <em>foundations</em>
            </h1>
            <p>
              Component review only. These controls stay on this device and do
              not update the website or your account.
            </p>
            <div className="kit-row">
              <a href="./evidence.html">Compare captures</a>
              <a href="./CareerRadar-F1B.zip" download>
                Download ZIP
              </a>
            </div>
          </div>
          <div className="landscape" aria-hidden="true" />
        </div>
        <nav aria-label="Review sections" className="kit-row">
          {topics.map((x) => (
            <a key={x} href={"#" + x}>
              {x}
            </a>
          ))}
        </nav>
        <section id="Brand">
          <h2>01　Brand</h2>
          <div className="swatches">
            {Object.entries(colours).map(([k, v]) => (
              <div key={k}>
                <div style={{ background: v }} />
                <strong>{k}</strong>
                <br />
                {v}
              </div>
            ))}
          </div>
          <div className="pair">
            <div>
              <h3 className="kit-heading">Type hierarchy</h3>
              <div className="display">CareerRadar</div>
              <div className="kit-title">DM Sans · Title</div>
              <p>
                Body text uses DM Sans. <em>Instrument Serif</em> adds emphasis.
              </p>
              <small className="kit-note">Metadata · 13px</small>
            </div>
            <div>
              <h3 className="kit-heading">Spacing scale</h3>
              {[4, 8, 12, 16, 24, 32, 48].map((n) => (
                <div className="measure" key={n}>
                  <span>{n}px</span>
                  <i style={{ width: n }} />
                </div>
              ))}
            </div>
          </div>
        </section>
        <section id="Actions">
          <h2>02　Actions</h2>
          <div className="kit-row">
            <Button
              variant="primary"
              onClick={() => {
                setBusy(true);
                action("Loading example started.");
                setTimeout(() => {
                  setBusy(false);
                  action("Example complete. No changes saved.");
                }, 1500);
              }}
              busyLabel={busy ? "Loading…" : ""}
            >
              Try loading <ArrowRight aria-hidden="true" />
            </Button>
            <Button onClick={() => action("Secondary action selected.")}>
              Secondary
            </Button>
            <Button
              variant="text"
              onClick={() => action("Text action selected.")}
            >
              Text action
            </Button>
            <Button
              variant="icon"
              aria-label="Reset feedback"
              onClick={() => action("Feedback reset.")}
            >
              <RotateCcw aria-hidden="true" />
            </Button>
            <Button disabled>Disabled</Button>
            <Button busyLabel="Loading…" />
            <Button
              variant="danger"
              onClick={() =>
                action("Removal example only. Nothing was deleted.")
              }
            >
              Remove
            </Button>
          </div>
          <p role="status">{receipt}</p>
          <Hint
            label="Control help"
            description="Use Tab to focus a control. Escape dismisses this hint."
          />
        </section>
        <section id="Fields">
          <h2>03　Fields</h2>
          <div className="pair">
            <div>
              <label className="kit-label">
                Text input
                <input className="kit-input" placeholder="Type a value" />
              </label>
              <label className="kit-label">
                Required input
                <input
                  className="kit-input"
                  required
                  aria-describedby="validation"
                  aria-invalid={invalid}
                  onBlur={(e) => validate(!e.target.value.trim())}
                  onChange={(e) => validate(!e.target.value.trim())}
                />
              </label>
              <span
                id="validation"
                className={invalid ? "kit-error" : "kit-note"}
                role="status"
              >
                {invalid
                  ? "Enter a value."
                  : "Leave blank and move focus to test validation."}
              </span>
            </div>
            <div>
              <label className="kit-label">
                Sort order
                <select className="kit-input">
                  <option>Last checked</option>
                  <option>Company</option>
                </select>
              </label>
              <label className="kit-option">
                <input type="checkbox" /> Remote only
              </label>
              <fieldset>
                <legend>Display density</legend>
                {["Compact", "Comfortable"].map((x) => (
                  <label key={x} className="kit-option">
                    <input
                      name="density"
                      type="radio"
                      defaultChecked={x === "Compact"}
                    />
                    {x}
                  </label>
                ))}
              </fieldset>
            </div>
          </div>
        </section>
        <section id="Discovery">
          <h2>04　Discovery</h2>
          <form
            className="kit-row"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              say(
                query.trim()
                  ? "Catalogue disconnected. No search was sent."
                  : "Enter a role or company.",
              );
            }}
          >
            <label className="kit-label">
              Search
              <input
                className="kit-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Role or company"
              />
            </label>
            <Button type="submit" variant="primary">
              <Search aria-hidden="true" />
              Search
            </Button>
          </form>
          <p role="status">{message}</p>
          <div className="kit-row">
            <button
              className="kit-chip"
              type="button"
              aria-pressed={remote}
              onClick={() => setRemote(!remote)}
            >
              {remote ? <Check size={18} /> : <SlidersHorizontal size={18} />}
              Remote
            </button>
            <span className="kit-badge">Offline review</span>
            <details>
              <summary>More options</summary>
              <Button
                variant="text"
                onClick={() => {
                  setRemote(false);
                  setQuery("");
                  say("Search controls cleared.");
                }}
              >
                Clear search
              </Button>
            </details>
          </div>
          <div className="pair">
            <article className="kit-card">
              <h3 className="kit-title">Job information</h3>
              <p>No connected job catalogue in this review.</p>
              <span className="kit-note">
                Empty state · No application action
              </span>
            </article>
            <article className="kit-card">
              <h3 className="kit-title">73 Strings</h3>
              <p>Bengaluru, India</p>
              <span className="kit-note">
                F0 directory record · Hiring status unverified
              </span>
            </article>
          </div>
          <nav className="kit-row" aria-label="Review topics">
            <Button
              aria-label="Previous topic"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </Button>
            <span role="status">
              {topics[page]} · {page + 1} of {topics.length}
            </span>
            <Button
              aria-label="Next topic"
              disabled={page === topics.length - 1}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </Button>
          </nav>
        </section>
        <section id="Surfaces">
          <h2>05　Surfaces</h2>
          <div className="kit-row">
            <DialogAction label="Open dialog" title="Review dialog">
              <p>Press Escape or Close to return to the opening control.</p>
            </DialogAction>
            <DialogAction label="Open sheet" title="Filter example" sheet>
              <label className="kit-option">
                <input
                  type="checkbox"
                  checked={remote}
                  onChange={(e) => setRemote(e.target.checked)}
                />
                Remote
              </label>
              <span className="kit-note">Updates the review chip only.</span>
            </DialogAction>
          </div>
        </section>
        <section id="Feedback">
          <h2>06　Feedback</h2>
          <div className="pair">
            <div className="kit-card">
              <h3 className="kit-title">Loading example</h3>
              <LoadingSkeleton label="Loading example" />
            </div>
            <div className="kit-card">
              <h3 className="kit-title kit-error">Unavailable</h3>
              <p>The review is offline.</p>
              <Button
                onClick={() =>
                  sayOffline("No catalogue connection configured.")
                }
              >
                Check availability
              </Button>
              <p role="status">{offline}</p>
            </div>
          </div>
        </section>
        <footer className="kit-row">
          <a href="../">F0 screenshots</a>
          <a href="../F1A/">F1A research</a>
          <a href="./standards.txt">Standards</a>
        </footer>
      </div>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Review />);
