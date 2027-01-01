// Presentation only. Never validate or change the Clerk signup value here.
export function displayName(raw: string): string {
  const value = raw.trim();
  if (
    !/\p{L}/u.test(value) ||
    /[<>@\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(value) ||
    value.includes("://")
  )
    return "";
  const parts = new Intl.Segmenter(undefined, {
    granularity: "grapheme",
  }).segment(value);
  let text = "",
    count = 0;
  for (const { segment } of parts) {
    if (++count > 28) return text + "…";
    if (segment.length > 48) return "";
    text += segment;
  }
  return text;
}
