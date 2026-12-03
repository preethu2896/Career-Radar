import { rebuildPublicCatalogue } from "../supabase/functions/_shared/publicHotBuilder.ts";
import { writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
const arg = (k: string) => {
    const i = process.argv.indexOf(k);
    const v = i < 0 ? undefined : process.argv[i + 1];
    return v && !v.startsWith("--") ? v : undefined;
  },
  production = process.argv.includes("--publish-production"),
  output = arg("--output");
if (!output) throw Error("OUTPUT_REQUIRED");
const raw = production ? process.env.TURSO_DATABASE_URL : arg("--endpoint"),
  token = production ? process.env.TURSO_AUTH_TOKEN : "local";
if (!raw || !token) throw Error("MISSING_PRIVATE_DATABASE_CONFIGURATION");
const target = new URL(raw.replace(/^libsql:/, "https:"));
if (production) {
  if (
    target.protocol !== "https:" ||
    !target.hostname.endsWith(".turso.io") ||
    target.username ||
    target.password ||
    target.search ||
    target.hash ||
    !["", "/"].includes(target.pathname)
  )
    throw Error("INVALID_PRODUCTION_TARGET");
} else if (!["127.0.0.1", "localhost"].includes(target.hostname))
  throw Error("LOCALHOST_ONLY");
const max = Math.min(15, Number(arg("--max-requests") ?? 15));
if (!Number.isSafeInteger(max) || max < 5) throw Error("INVALID_REQUEST_LIMIT");
const now = new Date(),
  fresh = new Date(+now - 72 * 3600000).toISOString(),
  ledger: any[] = [],
  mutations: any[] = [];
let baton: string | undefined,
  queue: any[] = [],
  rowsRead = 0,
  rowsWritten = 0;
const value = (v: any) =>
  v == null
    ? { type: "null" }
    : typeof v === "number"
      ? { type: Number.isInteger(v) ? "integer" : "float", value: String(v) }
      : { type: "text", value: String(v) };
const isMutation = (s: string) =>
  /^\s*(CREATE|ALTER|INSERT|UPDATE|DELETE)\b/i.test(s);
function audit(sql: string) {
  if (
    !/^(?:SELECT|PRAGMA|EXPLAIN|BEGIN|COMMIT|ROLLBACK|CREATE|ALTER|INSERT|UPDATE|DELETE)\b/i.test(
      sql.trim(),
    )
  )
    throw Error("UNSUPPORTED_STATEMENT");
  if (!isMutation(sql)) return;
  if (/\bcatalogue_(jobs|sources|companies)\b/i.test(sql))
    throw Error("ORIGINAL_CATALOGUE_MUTATION_BLOCKED");
  if (
    /^\s*(?:CREATE(?:\s+VIRTUAL)?\s+(?:TABLE|INDEX|TRIGGER)(?:\s+IF\s+NOT\s+EXISTS)?|ALTER\s+TABLE|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+public_[a-z0-9_]+\b/i.test(
      sql,
    )
  )
    return;
  if (
    /^INSERT INTO catalogue_meta\(key,value\)VALUES\('public_(?:model|generation|membership_hash|set_count|origin)',\?\)/i.test(
      sql,
    )
  )
    return;
  throw Error("ORIGINAL_CATALOGUE_MUTATION_BLOCKED");
}
async function request(ss: any[], close = false, cleanup = false) {
  if (ledger.length >= max - (cleanup ? 0 : 1))
    throw Error("PRODUCTION_REQUEST_BUDGET_EXHAUSTED");
  for (const s of ss) audit(s.sql);
  const row: any = {
    number: ledger.length + 1,
    statements: ss.length,
    rowsRead: null,
    rowsWritten: null,
  };
  ledger.push(row);
  const r = await fetch(new URL("/v2/pipeline", target), {
    method: "POST",
    headers: {
      authorization: "Bearer " + token,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      ...(baton ? { baton } : {}),
      requests: [
        ...ss.map((s) => ({
          type: "execute",
          stmt: {
            sql: s.sql,
            args: (s.args ?? []).map(value),
            want_rows: true,
          },
        })),
        ...(close ? [{ type: "close" }] : []),
      ],
    }),
    signal: AbortSignal.timeout(20000),
  });
  row.status = r.status;
  if (!r.ok) throw Error("PROVIDER_REQUEST_FAILED");
  const b = await r.json();
  baton = b.baton;
  let reads = 0,
    writes = 0;
  const result = [];
  for (let i = 0; i < ss.length; i++) {
    const item = b.results[i];
    if (item?.type !== "ok") throw Error("PROVIDER_STATEMENT_FAILED");
    const v = item.response.result;
    if (
      !Number.isSafeInteger(Number(v.rows_read)) ||
      !Number.isSafeInteger(Number(v.rows_written))
    )
      throw Error("UNKNOWN_PROVIDER_COST");
    reads += Number(v.rows_read);
    writes += Number(v.rows_written);
    if (isMutation(ss[i].sql)) mutations.push(ss[i]);
    result.push({
      rows: v.rows.map((cells: any[]) =>
        Object.fromEntries(
          v.cols.map((c: any, j: number) => [
            c.name,
            cells[j].type === "null"
              ? null
              : ["integer", "float"].includes(cells[j].type)
                ? Number(cells[j].value)
                : cells[j].value,
          ]),
        ),
      ),
    });
  }
  row.rowsRead = reads;
  row.rowsWritten = writes;
  rowsRead += reads;
  rowsWritten += writes;
  if (rowsRead > 10000 || rowsWritten > 10000)
    throw Error("MAINTENANCE_ROW_BUDGET_EXCEEDED");
  return result;
}
const cache = new Map<string, any>(),
  key = (s: any) =>
    s.sql.replace(/\s+/g, " ").trim() + "|" + JSON.stringify(s.args ?? []);
let prefetched = false,
  pragmas = false;
async function flush(extra: any[] = [], close = false) {
  const ss = [...queue, ...extra];
  queue = [];
  return request(ss, close);
}
const execute = async (s: any): Promise<any> => {
  if (typeof s === "string") s = { sql: s };
  if (/^SELECT 1\s*$/i.test(s.sql)) return { rows: [{ one: 1 }] };
  const k = key(s);
  if (cache.has(k)) {
    const r = cache.get(k);
    cache.delete(k);
    return r;
  }
  if (isMutation(s.sql) || /^BEGIN/i.test(s.sql)) {
    audit(s.sql);
    queue.push(s);
    return { rows: [] };
  }
  let extras = [s];
  if (!pragmas && s.sql.startsWith("PRAGMA table_info(")) {
    pragmas = true;
    extras = [
      "public_jobs",
      "public_job_details",
      "public_companies",
      "public_rowid_sequence",
    ].map((t) => ({ sql: `PRAGMA table_info(${t})` }));
  }
  if (
    !prefetched &&
    s.sql.startsWith("SELECT id,last_success_at FROM catalogue_sources")
  ) {
    prefetched = true;
    extras = [
      s,
      {
        sql: "SELECT rowid AS rid,id FROM public_jobs WHERE rowid>? ORDER BY rowid LIMIT 500",
        args: [0],
      },
      {
        sql: "SELECT rowid AS rid,id,content_hash FROM public_job_details WHERE rowid>? ORDER BY rowid LIMIT 500",
        args: [0],
      },
      {
        sql: "SELECT highwater,company_highwater FROM public_rowid_sequence WHERE id=1",
      },
      {
        sql: "SELECT rowid AS rid,id,record_json FROM public_companies WHERE rowid>? ORDER BY rowid LIMIT 500",
        args: [0],
      },
      {
        sql: "SELECT key,value FROM catalogue_meta WHERE key IN ('public_membership_hash','public_set_count')",
      },
      {
        sql: "SELECT key FROM public_sets WHERE key>? ORDER BY key LIMIT 1000",
        args: [""],
      },
      { sql: "SELECT n FROM public_sets WHERE key='locationCountry:india'" },
    ];
  }
  const pending = queue.length,
    result = await flush(extras);
  extras.forEach((item, i) => cache.set(key(item), result[pending + i]));
  const out = cache.get(k);
  cache.delete(k);
  return out;
};
const db: any = {
  execute,
  batch: async (ss: any[]) => {
    for (const s of ss) {
      audit(s.sql);
      queue.push(s);
    }
  },
  transaction: async () => {
    queue.push({ sql: "BEGIN IMMEDIATE" });
    return {
      execute,
      batch: db.batch,
      commit: async () => {
        await flush([{ sql: "COMMIT" }], true);
      },
      rollback: async () => {
        queue = [];
        if (baton) await request([{ sql: "ROLLBACK" }], true, true);
      },
    };
  },
};
try {
  const pre = await request([
    {
      sql: "SELECT name FROM sqlite_master WHERE type='table' AND name='public_jobs'",
    },
    {
      sql: "SELECT coalesce(sum(snapshot_count),0) AS n,count(*) AS sources FROM catalogue_sources WHERE enabled=1 AND last_success_at>=? AND last_success_at<=?",
      args: [fresh, now.toISOString()],
    },
    { sql: "SELECT sqlite_version() AS version" },
  ]);
  if (pre[0].rows.length)
    throw Error("PUBLIC_MODEL_ALREADY_EXISTS_NO_BLIND_RETRY");
  if (Number(pre[1].rows[0]?.n) > 100 || Number(pre[1].rows[0]?.sources) > 4)
    throw Error("ELIGIBLE_CATALOGUE_TOO_LARGE_FOR_LIGHT_PUBLISH");
  const report = await rebuildPublicCatalogue(db, {
    now,
    maxInputRows: 100,
    publicationOrigin: production ? "production" : "local",
  } as any);
  const header = {
    version: 2,
    kind: "eligible-hot-sql-replay",
    complete: true,
    production,
    at: now.toISOString(),
    expectedJobs: report.jobs,
    expectedCompanies: report.companies,
  };
  const bytes = gzipSync(
    [header, ...mutations].map((s) => JSON.stringify(s)).join("\n") + "\n",
  );
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, bytes, { mode: 0o600 });
  const checksum = createHash("sha256").update(bytes).digest("hex");
  await writeFile(output + ".sha256", checksum + "\n", { mode: 0o600 });
  const result = {
    ...report,
    sqliteVersion: pre[2].rows[0]?.version,
    production,
    requests: ledger.length,
    maxRequests: max,
    rowsRead,
    rowsWritten,
    originalJobWrites: 0,
    sourceWrites: 0,
    updatesEnabled: false,
    backupBytes: bytes.length,
    backupChecksum: checksum,
    ledger,
  };
  await writeFile(output + ".report.json", JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} catch (e: any) {
  queue = [];
  if (baton && ledger.length < max)
    try {
      await request([{ sql: "ROLLBACK" }], true, true);
    } catch {}
  await writeFile(
    output + ".failure.json",
    JSON.stringify(
      {
        error: e.message,
        production,
        requests: ledger.length,
        rowsRead,
        rowsWritten,
        ledger,
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  throw Error(e.message);
}
