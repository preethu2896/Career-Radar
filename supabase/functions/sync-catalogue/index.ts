import {
  updatesAllowed,
  planCrawl,
  usageAlerts,
} from "../_shared/catalogueCrawlPlan.ts";
import { rebuildPublicCatalogue } from "../_shared/publicHotBuilder.ts";
import { createClient } from "npm:@libsql/client@0.18.0/web";
import { collectFeed, type FeedBoard } from "../_shared/jobFeeds.ts";
import { writeCatalogueSnapshot } from "../_shared/catalogueWriter.ts";
Deno.serve(async (request) => {
  if (request.method !== "POST")
    return new Response("Method not allowed", { status: 405 });
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";
  if (!dryRun && !updatesAllowed(Deno.env))
    return Response.json(
      { disabled: true, reason: "Automatic updates are disabled" },
      { status: 423 },
    );
  if (
    !dryRun &&
    (!Deno.env.get("CATALOGUE_CACHE_PURGE_URL") ||
      !Deno.env.get("CATALOGUE_CACHE_PURGE_SECRET"))
  )
    return Response.json(
      { disabled: true, reason: "Cache purge is not configured" },
      { status: 423 },
    );
  if (!dryRun && Deno.env.get("CATALOGUE_UPDATE_BUDGET_CERTIFIED") !== "true")
    return Response.json(
      {
        disabled: true,
        reason: "The complete update-cycle budget is not certified",
      },
      { status: 423 },
    );
  const observed = Deno.env.get("TURSO_MONTHLY_ROWS_READ");
  if (observed !== undefined)
    for (const alert of usageAlerts(
      Number(observed),
      Number(Deno.env.get("TURSO_MONTHLY_READ_CAP") ?? 500000000),
    ))
      console.warn(JSON.stringify(alert));
  const expected = Deno.env.get("JOB_SYNC_SECRET");
  if (!expected) return new Response("Not configured", { status: 503 });
  const supplied =
    request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const digest = async (s: string) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    );
  const [a, b] = await Promise.all([digest(expected), digest(supplied)]);
  let different = 0;
  for (let i = 0; i < a.length; i++) different |= a[i]! ^ b[i]!;
  if (different) return new Response("Unauthorized", { status: 401 });
  const db = createClient({
      url: Deno.env.get("TURSO_DATABASE_URL")!,
      authToken: Deno.env.get("TURSO_AUTH_TOKEN")!,
    }),
    now = new Date().toISOString(),
    lease = crypto.randomUUID();
  // A future dispatcher must ingest the WHOLE cycle, then explicitly finalize
  // once. Never rescan/rewrite the hot model after each two-source worker claim.
  if (new URL(request.url).searchParams.get("finalize") === "1") {
    if (dryRun)
      return Response.json({
        dryRun: true,
        wouldPublish: true,
        databaseWrites: 0,
      });
    await rebuildPublicCatalogue(db, {
      publicationOrigin: "production",
      purge: async () => {
        const target = new URL(Deno.env.get("CATALOGUE_CACHE_PURGE_URL")!);
        if (target.protocol !== "https:") throw Error("PURGE_HTTPS_REQUIRED");
        const response = await fetch(target, {
          method: "POST",
          headers: {
            authorization:
              "Bearer " + Deno.env.get("CATALOGUE_CACHE_PURGE_SECRET"),
          },
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw Error("CDN_PURGE_FAILED");
      },
    });
    return Response.json({ finalized: true, scheduleEnabled: false });
  }
  const claim = await db.execute(
    dryRun
      ? {
          sql: "SELECT * FROM catalogue_sources WHERE enabled=1 ORDER BY next_due_at LIMIT 2",
        }
      : {
          sql: "UPDATE catalogue_sources SET lease_owner=?,lease_expires_at=? WHERE id IN (SELECT id FROM catalogue_sources WHERE enabled=1 AND next_due_at<=? AND (lease_expires_at IS NULL OR lease_expires_at<=?) ORDER BY next_due_at LIMIT 2) RETURNING *",
          args: [lease, new Date(Date.now() + 150000).toISOString(), now, now],
        },
  );
  const queue = [...claim.rows];
  const deadline = Date.now() + 108000,
    outcomes: any[] = [];
  await Promise.all(
    Array.from({ length: 1 }, async () => {
      while (queue.length && Date.now() < deadline - 2000) {
        const row: any = queue.shift()!;
        try {
          const c = await db.execute({
            sql: "SELECT name FROM catalogue_companies WHERE id=?",
            args: [row.company_id],
          });
          const source = {
            ...row,
            company_name: String(c.rows[0]!.name),
            source_urls: JSON.parse(String(row.source_urls)),
            discovery_roots: JSON.parse(String(row.discovery_roots)),
          };
          const peers =
            source.provider === "SCHEMA"
              ? await db.execute({
                  sql: "SELECT source_urls FROM catalogue_sources WHERE company_id=? AND id<>? AND provider='SCHEMA' AND enabled=1",
                  args: [row.company_id, row.id],
                })
              : { rows: [] };
          source.excluded_urls = peers.rows.flatMap((p: any) =>
            JSON.parse(p.source_urls),
          );
          if (source.provider === "WORKABLE" && !dryRun) {
            const stamp = Date.now();
            const slot = await db.execute({
              sql: "INSERT INTO catalogue_meta(key,value) VALUES('workable_next_slot',?) ON CONFLICT(key) DO UPDATE SET value=CAST(max(CAST(catalogue_meta.value AS INTEGER),?)+3000 AS TEXT) RETURNING value",
              args: [String(stamp + 3000), stamp],
            });
            const wait = Math.max(
              0,
              Number(slot.rows[0].value) - 3000 - Date.now(),
            );
            if (wait > 20000 || Date.now() + wait > deadline - 5000)
              throw Error("SOURCE_THROTTLED");
            if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
          }
          const jobs = await collectFeed(
            source as FeedBoard,
            fetch,
            new Date().toISOString(),
            Math.min(
              source.provider === "SCHEMA" ? 80000 : 35000,
              deadline - Date.now(),
            ),
          );
          const prior = await db.execute({
            sql: "SELECT id,company_id,source_job_id,content_hash,company_slug,role_slug,first_seen_at,published_at,status,missing_checks FROM catalogue_jobs WHERE source_id=?",
            args: [source.id],
          });
          const plan = planCrawl(prior.rows, jobs);
          if (dryRun) {
            outcomes.push({
              id: row.id,
              dryRun: true,
              ...plan,
              databaseWrites: 0,
            });
            continue;
          }
          const result = await writeCatalogueSnapshot(
            db,
            source,
            jobs,
            new Date().toISOString(),
            { deferHotRefresh: true, priorRows: prior.rows },
          );
          outcomes.push({ id: row.id, ...result });
        } catch (error) {
          if (!dryRun)
            await db.execute({
              sql: "UPDATE catalogue_sources SET last_error=?,next_due_at=?,lease_owner=NULL,lease_expires_at=NULL WHERE id=? AND lease_owner=?",
              args: [
                error instanceof Error
                  ? error.message.slice(0, 160)
                  : "SOURCE_FAILED",
                new Date(Date.now() + 3600000).toISOString(),
                row.id,
                lease,
              ],
            });
          outcomes.push({ id: row.id, error: "SOURCE_FAILED" });
        }
      }
    }),
  );
  if (!dryRun) {
    await db.execute({
      sql: "INSERT INTO catalogue_meta(key,value) VALUES('worker_last_run',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      args: [
        JSON.stringify({
          at: new Date().toISOString(),
          checked: outcomes.length,
          failed: outcomes.filter((x) => x.error).length,
        }),
      ],
    });
  }
  return Response.json({
    dryRun,
    outcomes: dryRun ? outcomes : undefined,
    publicationPending: !dryRun,
    checked: outcomes.length,
    failed: outcomes.filter((x) => x.error).length,
  });
});
