/** Keep real skill punctuation searchable without arbitrary substring scans. */
export function appendJobSearchAliases(text: string): string {
  const lower = text.toLowerCase();
  const aliases = [
    lower.includes("c++") ? "cpp" : "",
    lower.includes("c#") ? "csharp" : "",
    lower.includes(".net") ? "dotnet" : "",
  ];
  return (
    text +
    aliases
      .filter(
        (alias) =>
          alias && !new RegExp("(?:^|\\s)" + alias + "(?:$|\\s)").test(lower),
      )
      .map((alias) => " " + alias)
      .join("")
  );
}
export function normaliseJobSearchAliases(text: string): string {
  return text
    .replace(/(?<![\p{L}\p{N}])c\+\+(?![\p{L}\p{N}])/giu, "cpp")
    .replace(/(?<![\p{L}\p{N}])c#(?![\p{L}\p{N}])/giu, "csharp")
    .replace(/(?<![\p{L}\p{N}])\.net(?![\p{L}\p{N}])/giu, "dotnet");
}
/** Empty query is the normal browse page. A typed short/symbol-only query never
 * needs a database request. Only the job-search input is guarded here.
 */
export function shortJobSearchResult(url: URL) {
  if ((url.searchParams.get("action") ?? "jobs") !== "jobs") return null;
  const q = (url.searchParams.get("query") ?? "").trim();
  if (!q || q.length > 160) return null;
  const searchNotice = !/[\p{L}\p{N}]/u.test(q)
    ? "Use a job title, skill or company name."
    : (normaliseJobSearchAliases(q).match(/[\p{L}\p{N}]/gu) ?? []).length < 2
      ? "Type at least 2 characters to search."
      : "";
  return searchNotice
    ? {
        rows: [],
        total: 0,
        postedCounts: { "": 0, "1": 0, "7": 0, "30": 0 },
        searchNotice,
      }
    : null;
}
