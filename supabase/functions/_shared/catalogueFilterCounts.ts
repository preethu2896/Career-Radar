import type { CatalogueDatabase } from "./publicCatalogue.ts";

/** Common workplace/internship counts only. Fresher, arbitrary text, location and company
 * queries keep their exact matching path. No global job-table count is used here.
 */
export async function readPreparedFilterCounts(
  db: CatalogueDatabase,
  filters: { work: string; experience: string },
  now: Date,
) {
  if (filters.experience && filters.experience !== "internship")
    throw Error("UNSUPPORTED_PREPARED_FILTER");
  const fresh = new Date(now.getTime() - 72 * 3600000).toISOString();
  const parts: string[] = [],
    args: Array<string | number> = [];
  if (filters.work) {
    parts.push("work_mode=?");
    args.push(filters.work);
  }
  if (filters.experience === "internship") parts.push("internship=1");
  const conditions = (alias: string) =>
    parts.map((p) => ` AND ${alias}.${p}`).join("");
  const total = await db.execute({
    sql: `SELECT coalesce(sum(f.n),0) AS total,min(s.last_success_at) AS oldest
      FROM catalogue_sources s CROSS JOIN catalogue_filter_counts f ON f.source_id=s.id
      WHERE s.enabled=1 AND s.last_success_at>=? AND f.n>0${conditions("f")}`,
    args: [fresh, ...args],
  });
  if (Number(total.rows[0]?.total ?? 0) === 0)
    return {
      counts: { "": 0, "1": 0, "7": 0, "30": 0 } as Record<string, number>,
      oldest: "",
    };
  const dates = [1, 7, 30].map((d) =>
    new Date(now.getTime() - d * 86400000).toISOString(),
  );
  const today = now.toISOString().slice(0, 10);
  // Whole days use prepared summaries. Only rolling-window boundary days and
  // today need exact timestamp checks; future-dated jobs are never counted early.
  const dayIndex =
    filters.experience === "internship"
      ? "catalogue_filter_day_intern"
      : "catalogue_filter_day_work";
  const jobIndex =
    filters.experience === "internship"
      ? "catalogue_job_intern_cover"
      : "catalogue_job_work_cover";
  const full = await db.execute({
    sql: `SELECT coalesce(sum(CASE WHEN d.day>? THEN d.n ELSE 0 END),0) AS d1,
      coalesce(sum(CASE WHEN d.day>? THEN d.n ELSE 0 END),0) AS d7,
      coalesce(sum(d.n),0) AS d30 FROM catalogue_filter_days d INDEXED BY ${dayIndex}
      WHERE d.day>? AND d.day<? AND d.day NOT IN (?,?,?)
      AND d.source_id IN (SELECT id FROM catalogue_sources WHERE enabled=1 AND last_success_at>=?) AND d.n>0${conditions("d")}`,
    args: [
      dates[0]!.slice(0, 10),
      dates[1]!.slice(0, 10),
      dates[2]!.slice(0, 10),
      today,
      ...dates.map((d) => d.slice(0, 10)),
      fresh,
      ...args,
    ],
  });
  const ranges = [
    ...dates.map((date) => [
      date.slice(0, 10),
      new Date(Date.parse(date.slice(0, 10) + "T00:00:00.000Z") + 86400000)
        .toISOString()
        .slice(0, 10),
    ]),
    [today, now.toISOString()],
  ];
  const edge = await db.execute({
    sql: `SELECT coalesce(sum(CASE WHEN j.published_at>=? THEN 1 ELSE 0 END),0) AS d1,
      coalesce(sum(CASE WHEN j.published_at>=? THEN 1 ELSE 0 END),0) AS d7,
      coalesce(sum(CASE WHEN j.published_at>=? THEN 1 ELSE 0 END),0) AS d30 FROM (
      ${ranges
        .map(
          (_, i) => `SELECT j.source_id,j.published_at FROM catalogue_sources s
        CROSS JOIN catalogue_jobs j INDEXED BY ${jobIndex} ON j.source_id=s.id
        WHERE s.enabled=1 AND s.last_success_at>=? AND j.status='OPEN'
        AND j.published_at>=? AND j.published_at${i === 3 ? "<=" : "<"}?${conditions("j")}`,
        )
        .join(" UNION ALL ")}
      ) j`,
    args: [...dates, ...ranges.flatMap((r) => [fresh, ...r, ...args])],
  });
  const counts: Record<string, number> = {
    "": Number(total.rows[0]?.total ?? 0),
  };
  ["1", "7", "30"].forEach((key, i) => {
    const column = "d" + [1, 7, 30][i];
    counts[key] =
      Number(full.rows[0]?.[column] ?? 0) + Number(edge.rows[0]?.[column] ?? 0);
  });
  return { counts, oldest: String(total.rows[0]?.oldest ?? "") };
}
