import { useEffect, useRef } from "react";
import "./walkthrough.css";

const steps = [
  [
    "Discover",
    "Find jobs and explore companies beyond the usual names.",
    ["gingham", "rust", "face"],
  ],
  [
    "Review",
    "Explore the role, understand the company and decide where you want to apply.",
    ["tassel", "book"],
  ],
  [
    "Apply",
    "Unlock application links and continue directly to the employer's own site.",
    ["Glide"],
  ],
] as const;

export function CareerWalkthrough() {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = section.current;
    const hero = document.getElementById("scene");
    if (!root || !hero || !window.IntersectionObserver) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const rows = root.querySelectorAll<HTMLElement>(".source-step");
    const stopped = () =>
      document.hidden ||
      reduced.matches ||
      hero.dataset.motionPaused === "true";
    function finish(row: HTMLElement) {
      row.dataset.phase = "done";
    }
    const sync = () => {
      if (stopped()) rows.forEach(finish);
    };
    const changes = new MutationObserver(sync);
    changes.observe(hero, {
      attributes: true,
      attributeFilter: ["data-motion-paused"],
    });
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const row = entry.target as HTMLElement;
          if (entry.isIntersecting && row.dataset.phase === "waiting") {
            if (stopped() || entry.boundingClientRect.top < 0) finish(row);
            else row.dataset.phase = "playing";
          } else if (!entry.isIntersecting && row.dataset.phase === "playing")
            finish(row);
        }
      },
      { rootMargin: `0px 0px -${Math.round(window.innerHeight * 0.26)}px 0px` },
    );
    rows.forEach((row) => {
      row.dataset.phase = stopped() ? "done" : "waiting";
      observer.observe(row);
    });
    return () => {
      observer.disconnect();
      changes.disconnect();
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return (
    <section
      id="how-it-works"
      className="source-guide"
      ref={section}
      aria-labelledby="career-walkthrough-heading"
    >
      <div className="walkthrough-heading">
        <span>How it works</span>
        <h2 id="career-walkthrough-heading">
          Find your next role.
          <br />
          <em>Go straight to the source.</em>
        </h2>
        <p>
          Explore jobs and companies, understand your opportunities and apply
          directly on the employer's own site.
        </p>
      </div>
      {steps.map(([title, description, layers], i) => (
        <div
          className="source-step"
          key={title}
          onAnimationEnd={(e) => {
            if (e.animationName === "source-arrive")
              e.currentTarget.dataset.phase = "done";
          }}
        >
          <div className="source-art" aria-hidden="true">
            {layers.map((layer) => (
              <picture key={layer}>
                <source
                  media="(max-width:600px)"
                  srcSet={"/hero/m" + layer + ".webp"}
                />
                <img
                  alt=""
                  decoding="async"
                  loading="lazy"
                  src={"/hero/" + layer + ".webp"}
                />
              </picture>
            ))}
          </div>
          <div className="source-copy">
            <span>Step 0{i + 1}</span>
            <h3>{title}.</h3>
            <p>{description}</p>
          </div>
        </div>
      ))}
      <a className="primary-button" href="/jobs">
        Explore jobs <span aria-hidden="true">→</span>
      </a>
    </section>
  );
}
