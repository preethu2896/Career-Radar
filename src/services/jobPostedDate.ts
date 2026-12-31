/** Only employer-supplied published_at is eligible; never use checked timestamps. */
export function jobPostedDate(value: string | null | undefined, now = Date.now()): string | null {
  if (!value?.trim()) return null;
  const posted = Date.parse(value);
  if (!Number.isFinite(posted) || posted > now) return null;
  const hours = Math.floor((now - posted) / 3_600_000);
  if (hours < 1) return "Posted today";
  if (hours < 24) return `Posted ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  return `Posted ${days} ${days === 1 ? "day" : "days"} ago`;
}
