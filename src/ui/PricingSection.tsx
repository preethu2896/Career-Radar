import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { FaqList } from "./CareerFaqSection.js";
import { formatPrice, passes, type Region, type Duration } from "./pricing.js";
import "./pricingSection.css";

const questions = [
  [
    "Can I use CareerRadar for free?",
    "Yes. You can browse jobs, explore companies, search and filter opportunities and read job descriptions for free.",
  ],
  [
    "Will my Pro pass renew automatically?",
    "No. Pro passes are designed as one-time purchases for a fixed access period. There is no automatic renewal.",
  ],
  [
    "What happens when my Pro pass expires?",
    "You can continue using CareerRadar's free discovery features. Pro-only access ends when your pass expires.",
  ],
  [
    "Does CareerRadar guarantee a job?",
    "No. CareerRadar helps you discover opportunities and access original application destinations. Hiring decisions are made by employers.",
  ],
  [
    "Can I purchase Pro access now?",
    "Pro access is coming soon. Purchases will become available after payment and access systems are ready.",
  ],
] as const;

function Benefits({ items }: { items: string[] }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item}>
          <Check size={18} aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
  );
}

export function PricingSection({
  standalone = false,
}: {
  standalone?: boolean;
}) {
  const [region, setRegion] = useState<Region>("USD");
  const [days, setDays] = useState<Duration>(30);
  const Heading = standalone ? "h1" : "h2";
  const Plan = standalone ? "h2" : "h3";
  return (
    <section
      id="pricing"
      className="cr-price"
      aria-labelledby="membership-heading"
    >
      <div className="pass-intro">
        <span>Simple, transparent pricing</span>
        <Heading id="membership-heading">
          Explore freely.
          <br />
          <em>Unlock when you're ready.</em>
        </Heading>
        <p>
          Discover jobs and companies for free. Unlock application access when
          you're ready to take the next step.
        </p>
        <label>
          Pricing region
          <select
            value={region}
            onChange={(e) => setRegion(e.target.value as Region)}
          >
            <option value="USD">International — USD</option>
            <option value="INR">India — INR</option>
          </select>
        </label>
      </div>
      <div className="pass-pair">
        <article>
          <Plan>Free</Plan>
          <p>Discover your next opportunity.</p>
          <div className="pass-amount">
            <strong>{formatPrice(region, 0)}</strong> forever
          </div>
          <Benefits
            items={[
              "Browse available jobs.",
              "Explore companies.",
              "Search and filter opportunities.",
              "Read full job descriptions.",
              "Three free application link unlocks.",
            ]}
          />
          <small>
            Sign in for three unlocks in total. Reopening the same job uses no
            additional unlock.
          </small>
          <a href="/jobs">
            Start exploring <ArrowRight size={18} aria-hidden="true" />
          </a>
        </article>
        <article className="pass-pro">
          <Plan>CareerRadar Pro</Plan>
          <p>More access when you're actively job hunting.</p>
          <div className="pass-amount" role="status" aria-atomic="true">
            <strong>{formatPrice(region, days)}</strong> / {days} days
          </div>
          <div
            className="pass-options"
            role="group"
            aria-label="Pro pass duration"
          >
            {passes.map((d) => (
              <label key={d}>
                <input
                  type="radio"
                  name="pass-duration"
                  checked={d === days}
                  onChange={() => setDays(d)}
                />
                <span>{d} days</span>
              </label>
            ))}
          </div>
          <p className="pass-terms">One-time payment. No auto-renewal.</p>
          <Benefits
            items={[
              "Everything included in Free.",
              "Unlimited application link unlocks during the active pass.",
              "Access to protected company career links.",
              "Direct access to original employer application destinations.",
            ]}
          />
          <small id="pass-status">
            For individual job searches only. Purchases are currently
            unavailable.
          </small>
          <button disabled type="button" aria-describedby="pass-status">
            Pro access — coming soon
          </button>
        </article>
      </div>
      <p className="pass-note">
        Regional prices are for comparison only. Your selection does not
        determine purchase eligibility.
      </p>
      {standalone && (
        <section className="pass-questions" aria-labelledby="pass-faq">
          <h2 id="pass-faq">Pricing questions</h2>
          <FaqList items={questions} />
        </section>
      )}
    </section>
  );
}
