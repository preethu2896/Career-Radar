// From career-profile.mjs (MIT, see LICENSE.career-ops.txt). Browser-only subset.
export function normalizeKey(value) {
  return String(value).normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
}
export function splitSkills(value) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const ch of value) {
    if ('([{'.includes(ch)) depth++;
    else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
    if (depth === 0 && ',;|'.includes(ch)) { parts.push(current); current = ''; } else current += ch;
  }
  parts.push(current);
  return parts.map((s) => s.trim()).filter(Boolean);
}
