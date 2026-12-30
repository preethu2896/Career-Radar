import { useEffect, useRef, useState } from "react";
import "./companyLogoMarquee.css";

// Catalogue membership alone does not establish a public profile URL.
export const featuredCompanies = [
  "Google",
  "Flipkart",
  "Microsoft",
  "Infosys",
  "Amazon",
  "Razorpay",
  "Apple",
  "PhonePe",
  "Meta",
  "TCS",
  "Netflix",
  "Swiggy",
  "NVIDIA",
  "Zomato",
  "Adobe",
  "Meesho",
  "Samsung",
  "Zoho",
  "Uber",
  "Wipro",
  "Salesforce",
  "Paytm",
  "Atlassian",
  "Freshworks",
] as const;
export function CompanyLogoMarquee() {
  const section = useRef<HTMLElement>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    let visible = false;
    const sync = () => setRunning(visible && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      sync();
    });
    observer.observe(section.current!);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return (
    <section
      ref={section}
      className="company-strip"
      aria-label="Featured companies"
      data-running={running}
    >
      <div
        className="strip-window"
        tabIndex={0}
        role="group"
        aria-label="Featured companies"
      >
        <div className="strip-track">
          {[0, 1].map((copy) => (
            <ul key={copy} aria-hidden={copy === 1}>
              {featuredCompanies.map((name) => (
                <li key={name}>
                  <img
                    width="136"
                    height="36"
                    src={"/marquee/" + name.toLowerCase() + ".svg"}
                    alt={name}
                    loading="lazy"
                    decoding="async"
                  />
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}
