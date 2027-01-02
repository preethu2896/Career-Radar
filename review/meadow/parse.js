import { aliasSectionKey } from "./aliases.mjs";
import { normalizeKey, splitSkills } from "./skills.mjs";
import { parseResumeText } from "../../src/services/resumeParser";
import { safeLink, sensitive, nameCandidate } from "./validation.js";
const heads = {
  summary: "Summary",
  competencies: "Skills",
  skills: "Skills",
  education: "Education",
  experience: "Experience",
  awards: "Achievements",
  projects: "Projects",
  certifications: "Certifications",
  internships: "Internships",
  internship: "Internships",
  languages: "Languages",
  "spoken languages": "Languages",
  publications: "Publications",
  volunteering: "Volunteering",
  "volunteer experience": "Volunteering",
  "career objective": "Summary",
  "professional introduction": "Summary",
  achievements: "Achievements",
  "professional links": "Links",
  links: "Links",
  "soft skills": "Skills",
  "technical skills": "Skills",
  "professional summary": "Summary",
  "employment history": "Experience",
  "work experience": "Experience",
};
export function enhance(pages, annotations, adapt = true) {
  let items = [],
    section = "Header",
    lines = [],
    clipped = false;
  function add(k, v, p) {
    v = v?.trim();
    if (
      !v ||
      sensitive.test(v) ||
      items.some((t) => t.k === k && normalizeKey(t.v) === normalizeKey(v))
    )
      return;
    if (v.length > 1200 || items.length >= 180) {
      clipped = true;
      return;
    }
    items.push({ k, v, p });
  }
  for (const [i, page] of pages.entries())
    for (let raw of page.split("\n")) {
      const line = raw.trim().replace(/^[•▪]\s*/, "");
      if (!line) continue;
      if (line.length > 1200) {
        clipped = true;
        continue;
      }
      const [label, ...rest] = line.split(/[:：]/),
        tag = label.trim().toLowerCase();
      if (
        /^(references?|referees|personal details|personal information|additional information|declaration|hobbies|interests|private|family details)\b/i.test(
          line,
        )
      ) {
        section = "Skip";
        continue;
      }
      const h = Object.hasOwn(heads, tag)
        ? heads[tag]
        : adapt
          ? heads[aliasSectionKey(tag)]
          : null;
      if (h) {
        section = h;
        lines.push(h);
        if (!rest.join("").trim()) continue;
      }
      const v = h ? rest.join(":").trim() : line,
        p = i + 1;
      if (section === "Skip" || sensitive.test(v)) continue;
      if (
        section === "Header" &&
        /^(headline|professional headline|location|city|country)$/i.test(tag)
      ) {
        let val = rest.join(":").trim();
        if (tag.includes("headline")) add("Headline", val, p);
        else if (/^[\p{L}\p{M} .,’-]+$/u.test(val)) add("Location", val, p);
        continue;
      }
      const urls = v.match(/https?:\/\/[^\s]+/gi) || [];
      for (const link of urls) if (safeLink(link)) add("Links", link, p);
      if (urls.some((u) => !safeLink(u)) || /javascript:|data:|www\./i.test(v))
        continue;
      if (section === "Header") {
        if (!lines.length && nameCandidate(v)) add("Name", v, p);
        lines.push(v);
        continue;
      }
      if (/@|\d{7,}/.test(v)) continue;
      lines.push(v);
      if (section === "Skills" || section === "Languages") {
        let clean = v.replace(
          /^(tools|platforms|programming languages|frameworks|libraries|databases|technologies|general skills):\s*/i,
          "",
        );
        for (const part of adapt ? splitSkills(clean) : clean.split(/[,;|]/))
          add(section, part, p);
      } else if (section !== "Links") add(section, v, p);
    }
  for (const { url, p } of annotations) if (safeLink(url)) add("Links", url, p);
  const facts = parseResumeText(lines.join("\n"));
  for (let [k, v] of [
    ["Phone", facts.phone],
    ["Email", facts.email],
  ]) {
    if (
      v &&
      pages[0].includes(v) &&
      lines.slice(0, 6).includes(lines.find((l) => l.includes(v)))
    )
      add(k, v, 1);
  }
  if (!items.some((x) => x.k === "Skills"))
    for (const skill of facts.skills)
      if (lines.some((l) => l.toLowerCase().includes(skill.toLowerCase())))
        add("Skills", skill, "match");
  if (facts.totalExperienceYears != null)
    add(
      "Experience estimate",
      "About " + facts.totalExperienceYears + " years",
      "derived",
    );
  return { items, roles: facts.targetRoles, clipped };
}
