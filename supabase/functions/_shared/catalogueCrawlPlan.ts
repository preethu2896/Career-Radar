export function updatesAllowed(env: {
  get: (k: string) => string | undefined;
}) {
  return (
    env.get("CATALOGUE_UPDATES_ENABLED") === "true" &&
    env.get("CATALOGUE_UPDATES_KILL_SWITCH") !== "true"
  );
}
export function planCrawl(prior: any[], jobs: any[], successful = true) {
  if (!successful) throw Error("CRAWL_FAILED");
  const ids = new Set(jobs.map((j) => j.source_job_id));
  if (ids.size !== jobs.length) throw Error("DUPLICATE_SOURCE_ID");
  const active = prior.filter((j) => j.status !== "CLOSED");
  if (!jobs.length) throw Error("EMPTY_CRAWL_REQUIRES_REVIEW");
  if (active.length && jobs.length < active.length / 2)
    throw Error("DROP_OVER_50_PERCENT_REQUIRES_REVIEW");
  const known = new Map(prior.map((j) => [j.source_job_id, j]));
  const missing = active.filter((j) => !ids.has(j.source_job_id));
  return {
    wouldAdd: jobs.filter((j) => !known.has(j.source_job_id)).length,
    wouldClose: missing.filter((j) => Number(j.missing_checks ?? 0) + 1 >= 2)
      .length,
    wouldMarkMissing: missing.filter(
      (j) => Number(j.missing_checks ?? 0) + 1 < 2,
    ).length,
    existingPresent: jobs.filter((j) => known.has(j.source_job_id)).length,
  };
}
export function usageAlerts(reads: number, cap = 500000000) {
  if (!Number.isFinite(reads) || reads < 0 || !Number.isFinite(cap) || cap <= 0)
    throw Error("INVALID_USAGE");
  return [50, 80, 95]
    .filter((level) => reads >= (cap * level) / 100)
    .map((level) => ({
      event: "TURSO_READ_BUDGET",
      level,
      reads,
      cap,
      remaining: Math.max(0, cap - reads),
    }));
}
