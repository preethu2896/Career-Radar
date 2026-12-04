import {
  updatesAllowed,
  planCrawl,
  usageAlerts,
} from "../_shared/catalogueCrawlPlan.ts";
import {
  finalizeIncremental,
  ingestIncrementalSource,
  drainPurgeOutbox,
  claimIncrementalSources,
} from "../_shared/incrementalCatalogue.ts";
import { meteredCatalogueWriter } from "../_shared/catalogueWriteTransport.ts";
import { queueOriginUsage } from "../_shared/catalogueUsageReporter.ts";
import { expandPublicIndex } from "../_shared/publicIndexCodec.ts";
import { collectFeed, type FeedBoard } from "../_shared/jobFeeds.ts";

Deno.serve(async (request) => {
  if (request.method !== "POST")
    return new Response("Method not allowed", { status: 405 });
  return Response.json(
    {
      disabled: true,
      reason:
        "Day 1 is manual-only. Scheduling requires first-run confirmation.",
      approvedSourceCount: 3,
    },
    { status: 423 },
  );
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
  if (!dryRun) {
    try {
      const endpoint = Deno.env.get("CATALOGUE_ALERT_ENDPOINT"),
        secret = Deno.env.get("CATALOGUE_ALERT_SECRET");
      if (!endpoint || !secret) throw Error();
      const target = new URL(endpoint);
      target.pathname = "/api/catalogue-usage";
      const r = await fetch(target, {
        method: "POST",
        headers: {
          authorization: "Bearer " + secret,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          requestId: "worker-preflight-" + crypto.randomUUID(),
          at: new Date().toISOString(),
          action: "ingest",
          rowsRead: 0,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!r.ok) throw Error();
      const health = await r.json();
      if (
        health.incomplete ||
        !Number.isFinite(health.rowsRead) ||
        health.rowsRead >=
          Math.min(
            125000000,
            Number(Deno.env.get("TURSO_MONTHLY_READ_CAP") ?? 500000000) * 0.8,
          )
      )
        throw Error();
    } catch {
      return Response.json(
        { disabled: true, reason: "Usage ledger or budget is not healthy" },
        { status: 423 },
      );
    }
  }
  const db = meteredCatalogueWriter(
      Deno.env.get("TURSO_DATABASE_URL")!,
      Deno.env.get("TURSO_AUTH_TOKEN")!,
    ),
    now = new Date().toISOString(),
    lease = crypto.randomUUID();
  const finish = async (data: any, action: string) => {
    queueOriginUsage(
      {
        requestId: crypto.randomUUID(),
        at: new Date().toISOString(),
        action,
        rowsRead: db.rowsRead,
        measurement: db.measurementKnown ? "complete" : "partial",
      },
      Deno.env,
    );
    console.log(
      JSON.stringify({
        event: "catalogue_update_usage",
        at: new Date().toISOString(),
        action,
        rowsRead: db.rowsRead,
        rowsWritten: db.rowsWritten,
      }),
    );
    await db.close();
    return Response.json({
      ...data,
      rowsRead: db.rowsRead,
      rowsWritten: db.rowsWritten,
    });
  };
  try {
    // A future dispatcher must ingest the WHOLE cycle, then explicitly finalize
    // once. Never rescan/rewrite the hot model after each two-source worker claim.
    if (new URL(request.url).searchParams.get("finalize") === "1") {
      if (dryRun)
        return Response.json({
          dryRun: true,
          wouldPublish: true,
          databaseWrites: 0,
        });
      const alert = async (message: string) => {
        const endpoint = Deno.env.get("CATALOGUE_ALERT_ENDPOINT"),
          secret = Deno.env.get("CATALOGUE_ALERT_SECRET");
        if (!endpoint || !secret) throw Error("ALERT_NOT_CONFIGURED");
        const r = await fetch(endpoint, {
          method: "POST",
          headers: {
            authorization: "Bearer " + secret,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            operation: message.includes("cap") ? "LAUNCH_CAP" : "PURGE_FAILED",
            message,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) throw Error("OPERATION_ALERT_FAILED");
      };
      const result = await finalizeIncremental(db, { alert });
      const purge = await drainPurgeOutbox(
        db,
        async () => {
          const target = new URL(Deno.env.get("CATALOGUE_CACHE_PURGE_URL")!);
          if (target.protocol !== "https:") throw Error("PURGE_HTTPS_REQUIRED");
          const response = await fetch(target, {
            method: "POST",
            headers: {
              authorization:
                "Bearer " + Deno.env.get("CATALOGUE_CACHE_PURGE_SECRET"),
            },
            signal: AbortSignal.timeout(60000),
          });
          if (!response.ok) throw Error("CDN_PURGE_FAILED");
        },
        alert,
      );
      return finish(
        { finalized: true, result, purge, scheduleEnabled: false },
        "finalize",
      );
    }
    const claim = await claimIncrementalSources(
      db,
      new Date(now),
      lease,
      new URL(request.url).searchParams.get("after") ?? "",
      dryRun,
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
              if (wait)
                await new Promise((resolve) => setTimeout(resolve, wait));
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
            if (dryRun) {
              const prior = await db.execute({
                sql: "SELECT payload FROM public_source_checkpoints WHERE id=?",
                args: [source.id],
              });
              if (!prior.rows[0])
                throw Error("SOURCE_REQUIRES_EXPLICIT_REGISTRATION");
              const active = JSON.parse(
                await expandPublicIndex(prior.rows[0].payload),
              ).jobs;
              outcomes.push({
                id: row.id,
                dryRun: true,
                ...planCrawl(active, jobs),
                databaseWrites: 0,
              });
              continue;
            }
            const result = await ingestIncrementalSource(
              db,
              source,
              jobs,
              new Date(),
              async (message) => {
                const endpoint = Deno.env.get("CATALOGUE_ALERT_ENDPOINT"),
                  secret = Deno.env.get("CATALOGUE_ALERT_SECRET");
                if (!endpoint || !secret) throw Error("ALERT_NOT_CONFIGURED");
                const r = await fetch(endpoint, {
                  method: "POST",
                  headers: {
                    authorization: "Bearer " + secret,
                    "content-type": "application/json",
                  },
                  body: JSON.stringify({ operation: "LAUNCH_CAP", message }),
                  signal: AbortSignal.timeout(10000),
                });
                if (!r.ok) throw Error("CAP_ALERT_FAILED");
              },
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
    return finish(
      {
        nextAfter: claim.rows.length
          ? claim.rows
              .map((r: any) => String(r.id))
              .sort()
              .at(-1)
          : null,
        dryRun,
        outcomes: dryRun ? outcomes : undefined,
        publicationPending: !dryRun,
        changedJobs: outcomes.reduce((n, x) => n + Number(x.changed ?? 0), 0),
        checked: outcomes.length,
        failed: outcomes.filter((x) => x.error).length,
      },
      "ingest",
    );
  } catch (error) {
    queueOriginUsage(
      {
        requestId: crypto.randomUUID(),
        at: new Date().toISOString(),
        action: "ingest",
        rowsRead: db.rowsRead,
        measurement: db.measurementKnown ? "complete" : "partial",
      },
      Deno.env,
    );
    await db.close();
    return Response.json(
      {
        error:
          error instanceof Error &&
          error.message === "ELIGIBLE_LAUNCH_CAP_EXCEEDED"
            ? "ELIGIBLE_LAUNCH_CAP_EXCEEDED"
            : "UPDATE_CYCLE_FAILED",
        rowsRead: db.rowsRead,
        rowsWritten: db.rowsWritten,
        scheduleEnabled: false,
      },
      { status: 503 },
    );
  }
});
