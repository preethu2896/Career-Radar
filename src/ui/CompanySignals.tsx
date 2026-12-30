import {
  ArrowRight,
  BriefcaseBusiness,
  MapPin,
  Building2,
  LockKeyhole,
} from "lucide-react";
import "./companySignals.css";

const categories = [
  [BriefcaseBusiness, "Open roles", "Discover available opportunities."],
  [MapPin, "Locations", "Explore where companies operate."],
  [Building2, "Company information", "Understand your next employer."],
  [LockKeyhole, "Career website", "Go directly to the source."],
] as const;

export function CompanySignals() {
  return (
    <section
      id="trust"
      className="company-signals"
      aria-labelledby="signals-title"
    >
      <div className="signals-inner">
        <div className="signals-intro">
          <span>Look beyond the listing</span>
          <h2 id="signals-title">
            Don't just find a job.
            <br />
            <em>Find the right company.</em>
          </h2>
          <p>
            Explore companies, discover their open roles and understand where
            your next opportunity could be.
          </p>
        </div>
        <div className="signals-preview">
          <div className="signals-perch" aria-hidden="true">
            <span>
              <canvas />
            </span>
            <span>
              <canvas />
            </span>
            <span>
              <canvas />
            </span>
          </div>
          <div className="signals-sheet">
            <h3>
              Company profile <small>Preview</small>
            </h3>
            <dl>
              {categories.map(([Icon, title, body]) => (
                <div key={title}>
                  <dt>
                    <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
                    {title}
                  </dt>
                  <dd>
                    {body}
                    {Icon === LockKeyhole && (
                      <small> Access restrictions apply.</small>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <a className="primary-button" href="/companies">
          Explore companies <ArrowRight size={17} aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
