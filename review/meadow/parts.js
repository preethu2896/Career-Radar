// Positional hints only when delimiters and the expected shape are present.
export function components(section, text) {
  const parts = text.split(/\s+\|\s+/).map((s) => s.trim());
  if (section === "Languages" && /^[^:]+: [^:]+$/.test(text))
    return [["Language", "Stated level"], text.split(": "), ": "];
  if (parts.length < 2 || parts.some((v) => !v)) return;
  const labels = {
    Experience: ["Role", "Employer", "Dates", "Contract"],
    Internships: ["Role", "Organization", "Dates", "Details"],
    Education: [
      "Qualification",
      "Institution",
      "Dates or year",
      "Grade or details",
    ],
    Projects: [
      "Project",
      "Description or tools",
      "Technologies",
      "Contribution",
    ],
    Certifications: ["Certification", "Issuer", "Date", "Expiry or ID"],
    Publications: ["Title", "Venue", "Date", "Link"],
    Volunteering: ["Role", "Organization", "Dates", "Contribution"],
  }[section];
  if (!labels || parts.length > labels.length) return;
  if (section !== "Projects" && !/\b(?:19|20)\d\d\b/.test(parts[2] || ""))
    return;
  return [labels, parts, " | "];
}
export function editor(k, v, id, esc) {
  const parts = components(k, v);
  if (!parts)
    return (
      '<textarea aria-label="' +
      k +
      ' entry" data-row=' +
      id +
      ">" +
      esc(v) +
      "</textarea>"
    );
  return (
    "<small>Check the suggested order against your PDF.</small>" +
    parts[1]
      .map(
        (x, j) =>
          "<label>" +
          parts[0][j] +
          '<input data-part="' +
          id +
          '" value="' +
          esc(x) +
          '"></label>',
      )
      .join("")
  );
}
