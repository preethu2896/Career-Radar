import {
  ORIGIN_AUTH_HEADER,
  verifyOriginSecret,
} from "../_shared/catalogueOriginSecurity.ts";
import { queueSettledOriginUsage } from "../_shared/catalogueUsageReporter.ts";
import { meteredCatalogueReader } from "../_shared/catalogueHttpReader.ts";
import { shortJobSearchResult } from "../_shared/catalogueSearch.ts";
import {
  PublicCatalogueCache,
  PublicCatalogueFlights,
  publicCatalogueCacheKey,
  publicCatalogueCacheAge,
} from "../_shared/catalogueResponseCache.ts";
import { catalogueCorsHeaders } from "../_shared/catalogueCors.ts";
import { publicCatalogueView } from "../_shared/catalogueVisibility.ts";
import { catalogueAccess } from "../_shared/catalogueAccess.ts";
import { catalogueRead } from "../_shared/publicCatalogue.ts";
const headers = {
  ...catalogueCorsHeaders,
  "content-type": "application/json",
  "cache-control": "no-store",
};
const cache = new PublicCatalogueCache();
const flights = new PublicCatalogueFlights<Response>();
const sharedReadScope = {};
let blockedUntil = 0;
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (!["GET", "POST"].includes(request.method))
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers,
    });
  const url = new URL(request.url);
  // Protect public catalogue reads with server-to-server origin auth (never CORS alone).
  // Private authenticated action=access keeps its own bearer JWT authentication.
  if (url.searchParams.get("action") !== "access") {
    const auth = verifyOriginSecret(request.headers.get(ORIGIN_AUTH_HEADER), {
      current: Deno.env.get("CATALOGUE_ORIGIN_SECRET"),
      next: Deno.env.get("CATALOGUE_ORIGIN_SECRET_NEXT"),
    });
    if (!auth.ok) {
      return new Response(
        JSON.stringify({ error: "Unauthorized catalogue origin request" }),
        { status: auth.reason === "NOT_CONFIGURED" ? 503 : 401, headers },
      );
    }
  }
  const dbUrl = Deno.env.get("TURSO_DATABASE_URL"),
    token = Deno.env.get("TURSO_AUTH_TOKEN");
  if (!dbUrl || !token)
    return new Response(JSON.stringify({ error: "Catalogue not configured" }), {
      status: 503,
      headers,
    });
  if (request.method === "POST") {
    try {
      const text = await request.text();
      if (text.length > 32000) throw Error("TOO_LARGE");
      const body = JSON.parse(text);
      for (const [k, v] of Object.entries(body)) {
        if (!["string", "number", "boolean"].includes(typeof v))
          throw Error("INVALID");
        url.searchParams.set(k, String(v));
      }
    } catch {
      return new Response(
        JSON.stringify({ error: "Invalid catalogue request" }),
        { status: 400, headers },
      );
    }
  }
  if (request.method === "GET" && url.href.length > 2500)
    return new Response(JSON.stringify({ error: "Query too long" }), {
      status: 400,
      headers,
    });
  const guarded = shortJobSearchResult(url);
  if (guarded)
    return new Response(JSON.stringify(guarded), {
      headers: { ...headers, "x-catalogue-rows-read": "0" },
    });
  const cacheKey =
    request.method === "GET" ? publicCatalogueCacheKey(url) : null;
  const cached = null; // Shared CDN owns caching; no cross-worker stale LRU after tag purge.
  if (cached)
    return new Response(cached, {
      headers: { ...headers, "x-catalogue-rows-read": "0" },
    });
  if (Date.now() < blockedUntil)
    return new Response(
      JSON.stringify({
        code: "CATALOGUE_READS_BLOCKED",
        error:
          "The jobs and companies catalogue is temporarily unavailable. Please try again later.",
      }),
      { status: 503, headers: { ...headers, "retry-after": "30" } },
    );
  const load = async () => {
    const usageRequestId = crypto.randomUUID();
    const started = performance.now();
    let readinessMs = 0,
      queryMs = 0;
    let db: ReturnType<typeof meteredCatalogueReader> | undefined;
    try {
      db = meteredCatalogueReader(dbUrl, token);
      const state = await db.execute(
        "SELECT key,value FROM catalogue_meta WHERE key IN ('public_model','public_generation','public_incremental')",
      );
      readinessMs = performance.now() - started;
      const ready = state.rows.some(
        (row) =>
          row.key === "public_model" && row.value === "eligible-public-v1",
      );
      if (!ready)
        queueSettledOriginUsage({
          requestId: usageRequestId,
          action: url.searchParams.get("action") ?? "jobs",
          reader: db,
          env: Deno.env,
        });
      if (!ready)
        return new Response(
          JSON.stringify(
            url.searchParams.get("action") === "health"
              ? { ready: false, status: "importing" }
              : { error: "Verified catalogue import is in progress" },
          ),
          {
            status: url.searchParams.get("action") === "health" ? 200 : 503,
            headers,
          },
        );
      if (url.searchParams.get("action") === "access") {
        const response = await catalogueAccess(request, db, url);
        console.log(
          JSON.stringify({
            event: "catalogue_read_usage",
            at: new Date().toISOString(),
            requestId: usageRequestId,
            action: "access",
            rowsRead: db.rowsRead,
            statements: db.statements,
          }),
        );
        queueSettledOriginUsage({
          requestId: usageRequestId,
          action: "access",
          reader: db,
          env: Deno.env,
        });
        return response;
      }
      const data: any = await catalogueRead(
        {
          execute: (statement) => db.execute(statement),
          cacheScope: sharedReadScope,
          publicIncremental: state.rows.some(
            (row) => row.key === "public_incremental" && row.value === "v2",
          ),
          publicGeneration: state.rows.find(
            (row) => row.key === "public_generation",
          )?.value as string | undefined,
          searchAliases: state.rows.some(
            (row) =>
              row.key === "search_aliases" && row.value === "skill-aliases-v1",
          ),
          filterCounts: state.rows.some(
            (row) =>
              row.key === "filter_counts" && row.value === "source-facets-v1",
          ),
          dailyCounts: state.rows.some(
            (row) => row.key === "read_model" && row.value === "posted-days-v1",
          ),
        },
        url,
      );
      queryMs = performance.now() - started - readinessMs;
      const text = JSON.stringify(publicCatalogueView(data));
      cache.set(
        cacheKey,
        text,
        publicCatalogueCacheAge(url.searchParams.get("action") ?? "jobs", data),
      );
      console.log(
        JSON.stringify({
          event: "catalogue_read_usage",
          at: new Date().toISOString(),
          requestId: usageRequestId,
          action: url.searchParams.get("action") ?? "jobs",
          rowsRead: db.rowsRead,
          statements: db.statements,
        }),
      );
      queueSettledOriginUsage({
        requestId: usageRequestId,
        action: url.searchParams.get("action") ?? "jobs",
        reader: db,
        env: Deno.env,
      });
      return new Response(text, {
        headers: {
          ...headers,
          "x-catalogue-rows-read": String(db.rowsRead),
          "x-catalogue-statements": String(db.statements),
          "server-timing": `catalogue;dur=${(performance.now() - started).toFixed(1)}, readiness;dur=${readinessMs.toFixed(1)}, query;dur=${queryMs.toFixed(1)}, turso;dur=${db.databaseMs.toFixed(1)}, ${db.statementMs.map((ms, i) => `sql${i + 1};dur=${ms.toFixed(1)}`).join(", ")}`,
        },
      });
    } catch (error) {
      if (db)
        queueSettledOriginUsage({
          requestId: usageRequestId,
          action: url.searchParams.get("action") ?? "jobs",
          reader: db,
          env: Deno.env,
        });
      const message = error instanceof Error ? error.message : "UNKNOWN";
      const code =
        /^(?:CATALOGUE_[A-Z0-9_]+|ROWS_READ_UNAVAILABLE|READ_ONLY_TRANSPORT)$/.test(
          message,
        )
          ? message
          : "PUBLIC_READ_FAILED";
      console.error(
        JSON.stringify({
          event: "catalogue_read_error",
          code,
          knownRowsRead: db?.rowsRead ?? 0,
          measurement: "partial",
          at: new Date().toISOString(),
        }),
      );
      const failureHeaders = {
        ...headers,
        "x-catalogue-error-code": code,
        "x-catalogue-rows-read": String(db?.rowsRead ?? 0),
        "x-catalogue-read-measurement": "partial",
      };
      const blocked =
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        String(error.code) === "BLOCKED";
      if (blocked) {
        blockedUntil = Date.now() + 30000;
        console.error("Catalogue database reads blocked by provider limit");
      }
      const known =
        error instanceof Error &&
        ["INVALID_QUERY", "UNKNOWN_ACTION", "CURSOR_EXPIRED"].includes(
          error.message,
        );
      return new Response(
        JSON.stringify({
          ...(message === "CURSOR_EXPIRED" ? { code: "CURSOR_EXPIRED" } : {}),
          ...(blocked ? { code: "CATALOGUE_READS_BLOCKED" } : {}),
          error: blocked
            ? "The jobs and companies catalogue is temporarily unavailable. Please try again later."
            : known
              ? "Invalid catalogue request"
              : "Catalogue temporarily unavailable",
        }),
        {
          status: known ? 400 : 503,
          headers: blocked
            ? { ...failureHeaders, "retry-after": "300" }
            : failureHeaders,
        },
      );
    }
  };
  try {
    // Each caller owns its response stream, while the database work is shared.
    return (await flights.run(cacheKey, load)).clone();
  } catch {
    return new Response(
      JSON.stringify({ error: "Catalogue busy. Please retry shortly." }),
      {
        status: 503,
        headers: { ...headers, "retry-after": "1" },
      },
    );
  }
});
