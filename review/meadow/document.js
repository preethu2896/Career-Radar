import { components } from "./parts.js";
import { safeLink, sensitive } from "./validation.js";
export const limits = {
  "Target roles": 3,
  "Work preferences": 3,
  "Preferred locations": 50,
  Skills: 50,
};
export const single = [
  "Name",
  "Email",
  "Headline",
  "Phone",
  "Summary",
  "Location",
  "Experience estimate",
];
export function validEntry(k, v) {
  return (
    !!v.trim() &&
    v.length <=
      (["Name", "Target roles", "Preferred locations"].includes(k)
        ? 100
        : 1200) &&
    !sensitive.test(v) &&
    (k !== "Links" || safeLink(v)) &&
    (k !== "Email" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))
  );
}
const names = {
  Experience: ["role", "employer", "period", "contract"],
  Internships: ["role", "organization", "period", "details"],
  Education: ["qualification", "institution", "period", "grade"],
  Projects: ["title", "description", "tools", "contribution"],
  Certifications: ["title", "issuer", "issued", "credential"],
  Publications: ["title", "venue", "date", "link"],
  Volunteering: ["role", "organization", "period", "contribution"],
  Languages: ["language", "level"],
};
export function entry(k, v, source, revision) {
  const parts = components(k, v);
  const fields = parts
    ? Object.fromEntries(parts[1].map((value, i) => [names[k][i], value]))
    : { text: v };
  return { source, revision, fields };
}
export function historyFor(data, prior, source, revision) {
  const result = {};
  for (const [k, list] of Object.entries(data)) {
    result[k] = list.map((v) => {
      const keep = prior[k]?.find(
        (x) =>
          Object.values(x.fields).join(k === "Languages" ? ": " : " | ") === v,
      );
      return keep || entry(k, v, source, revision);
    });
  }
  return result;
}
