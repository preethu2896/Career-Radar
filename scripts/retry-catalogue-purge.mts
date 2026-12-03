import { meteredCatalogueWriter } from "../supabase/functions/_shared/catalogueWriteTransport.ts";
import { drainPurgeOutbox } from "../supabase/functions/_shared/incrementalCatalogue.ts";
import { reportOriginUsage } from "../supabase/functions/_shared/catalogueUsageReporter.ts";
if (!process.argv.includes("--production"))
  throw Error("EXPLICIT_ADMIN_FLAG_REQUIRED");
const db = meteredCatalogueWriter(
  process.env.TURSO_DATABASE_URL!,
  process.env.TURSO_AUTH_TOKEN!,
);
let pending = true;
try {
  for (let attempt = 0; attempt < 5; attempt++) {
    const result = await drainPurgeOutbox(
      db,
      async () => {
        const r = await fetch(process.env.CATALOGUE_CACHE_PURGE_URL!, {
          method: "POST",
          headers: {
            authorization: "Bearer " + process.env.CATALOGUE_CACHE_PURGE_SECRET,
          },
          signal: AbortSignal.timeout(10000),
        });
        if (!r.ok) throw Error("PURGE_FAILED");
      },
      async (message) => {
        const r = await fetch(process.env.CATALOGUE_ALERT_ENDPOINT!, {
          method: "POST",
          headers: {
            authorization: "Bearer " + process.env.CATALOGUE_ALERT_SECRET,
            "content-type": "application/json",
          },
          body: JSON.stringify({ operation: "PURGE_FAILED", message }),
        });
        if (!r.ok) throw Error("ALERT_FAILED");
      },
    );
    const next = (
      await db.execute({
        sql: "SELECT next_at FROM public_purge_outbox ORDER BY next_at LIMIT 1",
      })
    ).rows[0];
    pending = !!next;
    console.log(
      JSON.stringify({
        attempt: attempt + 1,
        ...result,
        stillPending: pending,
        updatesEnabled: false,
      }),
    );
    if (!pending) break;
    await new Promise((r) =>
      setTimeout(
        r,
        Math.min(30000, Math.max(1000, Date.parse(next.next_at) - Date.now())),
      ),
    );
  }
  await reportOriginUsage(
    {
      requestId: crypto.randomUUID(),
      at: new Date().toISOString(),
      action: "purge",
      rowsRead: db.rowsRead,
    },
    { get: (k) => process.env[k] },
  );
  if (pending) process.exitCode = 1;
} finally {
  await db.close();
}
