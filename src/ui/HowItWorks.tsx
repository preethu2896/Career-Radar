import {ArrowRight} from "lucide-react";
import {CompanySignals} from "./CompanySignals.js";
export { CareerWalkthrough } from "./walkthrough/CareerWalkthrough.js";

export function TrustAndAudienceSections({ onEnter }: { onEnter: () => void }) {
  return <><CompanySignals /><section className="career-radar-cta-section"><div className="career-radar-cta-inner"><h2 className="career-radar-cta-heading">Your next opportunity<br />could be closer<br /><em>than you think.</em></h2><p className="career-radar-cta-description">Discover companies beyond the obvious, understand the signals behind their opportunities, and find opportunities that reflect where you want your career to go.</p><button className="career-radar-cta-button" onClick={onEnter}>Explore Career Radar <ArrowRight size={17} /></button></div></section></>;
}
