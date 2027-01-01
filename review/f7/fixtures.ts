/** Isolated structural fixtures only. Never imported by production entry points. */
export type PreviewCompany = {
  id: string;
  name: string;
  industry?: string;
  location?: string;
  description?: string;
  liveJobCount?: number;
  logoUrl?: string;
  added?: boolean;
};
export const companies: PreviewCompany[] = Array.from(
  { length: 30 },
  (_, i) => ({
    id: "fixture-" + i,
    name:
      i === 3
        ? "A deliberately long company name for research and advanced technology"
        : "Company name " + String(i + 1).padStart(2, "0"),
    industry: i % 2 ? "Source industry B" : "Source industry A",
    location: i % 2 ? "Mumbai" : "Bengaluru",
    description:
      "A short source-provided company description belongs here. This is a controlled layout example.",
    ...(i % 4 === 0 ? { liveJobCount: i + 2 } : {}),
    added: i % 3 === 0,
  }),
);
// Existing cached identity used only to inspect real logo rendering; no vacancy or optional metadata claims.
companies[23] = { id: "existing-logo-example", name: "Atlan" };
