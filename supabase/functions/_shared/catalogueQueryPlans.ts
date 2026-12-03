/** A SCAN of a materialized/UNION result is not a SCAN of the base jobs table. */
export function jobTableScans(sql: string, rows: any[]) {
  const aliases = new Set(["catalogue_jobs"]);
  for (const m of sql.matchAll(/\bcatalogue_jobs\s+(?:AS\s+)?(\w+)/gi))
    if (!["INDEXED", "WHERE", "JOIN", "ON"].includes(m[1]!.toUpperCase()))
      aliases.add(m[1]!);
  const parents = new Map(rows.map((r) => [Number(r.id), Number(r.parent)]));
  const inside = (row: any, root: any) => {
    let n = Number(row.parent),
      seen = new Set<number>();
    while (n && !seen.has(n)) {
      if (n === Number(root.id)) return true;
      seen.add(n);
      n = parents.get(n) ?? 0;
    }
    return false;
  };
  return rows
    .filter((r) => {
      const m = String(r.detail).match(/^SCAN (\w+)(?:\s|$)/);
      if (!m || !aliases.has(m[1]!)) return false;
      const derived = rows.find((p) =>
        new RegExp("^(?:CO-ROUTINE|MATERIALIZE) " + m[1] + "(?:\\s|$)").test(
          String(p.detail),
        ),
      );
      return !derived || inside(r, derived);
    })
    .map((r) => String(r.detail));
}
