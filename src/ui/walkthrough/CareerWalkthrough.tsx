import { useEffect } from "react";
import "./walkthrough.css";

const steps = [
  [
    "Discover",
    "Find jobs and explore companies beyond the usual names.",
  ],
  [
    "Review",
    "Explore the role, understand the company and decide where you want to apply.",
  ],
  [
    "Apply",
    "Unlock application links and continue directly to the employer's own site.",
  ],
] as const;

export function CareerWalkthrough() {
  // The fragment can resolve before React has mounted its target.
  useEffect(() => {
    if (location.hash === "#how-it-works" && window.scrollY === 0) {
      document.getElementById("how-it-works")?.scrollIntoView({ behavior: "instant" });
    }
  }, []);
  return (
    <section
      id="how-it-works"
      className="source-guide"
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
      {steps.map(([title, description], i) => (
        <div
          className="source-step"
          key={title}
        >
          <div className="source-art" aria-hidden="true" />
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