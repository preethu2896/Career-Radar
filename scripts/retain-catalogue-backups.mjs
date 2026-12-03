import { list, del, head } from "@vercel/blob";
export function retentionPlan(blobs, keep = 7) {
  if (!Number.isSafeInteger(keep) || keep < 1) throw Error("INVALID_RETENTION");
  const backups = blobs.filter((b) =>
    /^catalogue-hot-backups\/[a-z0-9-]+\/catalogue\.jsonl\.gz$/i.test(
      b.pathname,
    ),
  );
  const sorted = [...backups].sort(
    (a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt),
  );
  return {
    keep: sorted.slice(0, keep),
    remove: sorted.slice(keep),
    policy: keep,
  };
}
if (
  import.meta.url === new URL(process.argv[1], "file:").href ||
  process.argv[1]
    ?.replaceAll("\\", "/")
    .endsWith("/retain-catalogue-backups.mjs")
) {
  let cursor;
  const blobs = [];
  do {
    const page = await list({
      prefix: "catalogue-hot-backups/",
      limit: 1000,
      cursor,
    });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  const plan = retentionPlan(blobs);
  const apply = process.argv.includes("--apply");
  // Verify the newest retained object before any pruning. Never touches job DBs.
  if (plan.keep.length) await head(plan.keep[0].url);
  if (apply) for (const old of plan.remove) await del(old.url);
  console.log(
    JSON.stringify({
      policy: "keep-last-7",
      stored: blobs.length,
      retained: plan.keep.length,
      wouldDelete: plan.remove.length,
      deleted: apply ? plan.remove.length : 0,
      dryRun: !apply,
      bytesRetained: plan.keep.reduce((n, b) => n + b.size, 0),
      sevenCopiesAtCurrentSize: plan.keep.length ? plan.keep[0].size * 7 : 0,
    }),
  );
}
