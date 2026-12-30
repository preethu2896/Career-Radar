import { BrandIdentity } from "./BrandIdentity.js";
import "./publicFooter.css";
const accountLinks = [
  ["/connect", "Use with AI"],
  ["/about", "About"],
  ["/pricing", "Pricing"],
  ["/help", "Help / FAQ"],
  ["/contact", "Contact"],
  ["/privacy", "Privacy"],
  ["/terms", "Terms"],
  ["/refund-policy", "Refund Policy"],
] as const;
export function AccountFooter() {
  return (
    <footer className="sf-footer cr-public-footer">
      <a className="auth-logo" href="/">
        career<span>radar</span>
      </a>
      <p>A clearer route to your next opportunity.</p>
      <nav aria-label="Footer">
        {accountLinks.map(([href, label]) => (
          <a href={href} key={href}>
            {label}
          </a>
        ))}
      </nav>
    </footer>
  );
}

const groups = [
  [
    "Explore",
    [
      ["/jobs", "Jobs"],
      ["/companies", "Companies"],
      ["/pricing", "Pricing"],
    ],
  ],
  [
    "Company",
    [
      ["/about", "About us"],
      ["/#how-it-works", "How it works"],
      ["/about#what-we-do", "Our approach"],
    ],
  ],
  [
    "Resources",
    [
      ["/help", "FAQs"],
      ["/contact", "Contact"],
    ],
  ],
  [
    "Legal",
    [
      ["/privacy", "Privacy Policy"],
      ["/terms", "Terms of Service"],
      ["/refund-policy", "Refund Policy"],
    ],
  ],
] as const;
export const publicFooterLinks = groups.flatMap<readonly [string, string]>(
  ([, links]) => links,
);

export function PublicFooter({ landing = false }: { landing?: boolean }) {
  return (
    <footer className="cr-end">
      <div className="cr-end-inner">
        <div className="cr-end-brand">
          <a className="brand-home" href="/" aria-label="CareerRadar home">
            <BrandIdentity />
          </a>
          <p>Find the signal behind the opportunity.</p>
        </div>
        {groups.map(([title, links]) => (
          <nav key={title} aria-label={title + " footer links"}>
            <h2>{title}</h2>
            {links.map(([href, label]) => (
              <a key={href} href={href}>
                {label}
              </a>
            ))}
          </nav>
        ))}
        <div className="cr-end-meta">
          <small>
            © {new Date().getFullYear()} CareerRadar. All rights reserved.
          </small>
          {landing && (
            <details className="footer-motion">
              <summary>Accessibility</summary>
            </details>
          )}
        </div>
      </div>
      <div className="cr-end-art" aria-hidden="true">
        {["Stack", "Mark", "Glide"].map((name) => (
          <picture key={name}>
            {landing && (
              <source
                media="(min-width: 601px)"
                srcSet={"/hero/" + name + ".webp"}
              />
            )}
            <img
              src={"/hero/m" + name + ".webp"}
              alt=""
              loading="lazy"
              decoding="async"
              width="72"
              height="72"
            />
          </picture>
        ))}
        <div className="landing-footer-wordmark">careerradar</div>
      </div>
    </footer>
  );
}
