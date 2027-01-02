export function safeLink(v) {
  try {
    let u = new URL(v);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      u.hostname.includes(".") &&
      !/^([\d.]+|localhost)$/.test(u.hostname) &&
      !u.hostname.endsWith(".local") &&
      !/token|secret|@|%40|signature|password/i.test(v)
    );
  } catch {
    return false;
  }
}
export const sensitive =
  /\b(?:religion|religious|caste|nationality|racial|ethnicity|gender|passport|social security|aadhaar|aadhar|bank|medical|disability|marital|dob|date of birth|salary|visa|family|references?|address|father|mother|pan card|political|health|diagnosis|age)\b|\d{12,}|[<>\u202a-\u202e\u2066-\u2069]/iu;
export function nameCandidate(text) {
  return (
    text.length <= 100 &&
    /^[\p{L}][\p{L}\p{M} .’'ʼ‐‑-]*$/u.test(text) &&
    !sensitive.test(text) &&
    !/^(?:resume|cv|curriculum vitae|contact|profile)$|\b(engineer|manager|developer|designer|analyst|consultant|student|director)\b/i.test(
      text,
    )
  );
}
