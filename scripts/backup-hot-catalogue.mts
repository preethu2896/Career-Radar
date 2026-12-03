import { localHrana } from "./localHrana.ts";
import { HOT_SCHEMA } from "../supabase/functions/_shared/publicHotSchema.ts";
import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { writeFile, readFile, stat } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  const v = i < 0 ? undefined : process.argv[i + 1];
  return v && !v.startsWith("--") ? v : undefined;
};
if (!process.argv.includes("--endpoint") || !process.argv.includes("--output"))
  throw Error(
    "Use --endpoint http://localhost:18080 --output <local.jsonl.gz>",
  );
const client = localHrana(arg("--endpoint")!),
  output = arg("--output")!;
const tables = [
  "public_jobs",
  "public_job_details",
  "public_companies",
  "public_sets",
  "public_catalogue_state",
  "public_rowid_sequence",
  "catalogue_meta",
];
const lines = [
    JSON.stringify({
      version: 1,
      kind: "eligible-hot-only",
      at: new Date().toISOString(),
    }),
  ],
  counts: Record<string, number> = {};
try {
  // A single consistent read transaction; never export catalogue_jobs or contacts.
  await client.execute({ sql: "BEGIN" });
  for (const table of tables) {
    let after: any = table === "public_sets" ? "" : 0;
    counts[table] = 0;
    while (true) {
      const col = table === "public_sets" ? "key" : "rowid";
      const r = await client.execute({
        sql: `SELECT ${table === "public_sets" ? "" : "rowid AS __rowid,"}* FROM ${table} WHERE ${col}>?${table === "catalogue_meta" ? " AND key IN ('public_model','public_generation','public_membership_hash','public_set_count','public_origin')" : ""} ORDER BY ${col} LIMIT 50`,
        args: [after],
      });
      if (!r.rows.length) break;
      counts[table] += r.rows.length;
      for (const row of r.rows) lines.push(JSON.stringify({ table, row }));
      after = r.rows.at(-1)[table === "public_sets" ? "key" : "__rowid"];
    }
  }
  await client.execute({ sql: "COMMIT" });
} finally {
  await client.close();
}
const bytes = gzipSync(lines.join("\n") + "\n"),
  checksum = createHash("sha256").update(bytes).digest("hex");
await writeFile(output, bytes, { mode: 0o600 });
await writeFile(output + ".sha256", checksum + "\n", { mode: 0o600 });
console.log(
  JSON.stringify({
    kind: "eligible-hot-only",
    counts,
    bytes: bytes.length,
    checksum,
    rowsRead: client.rowsRead,
    rowsWritten: client.rowsWritten,
    sevenCopies: bytes.length * 7,
    productionRequests: 0,
    exportOnly: true,
  }),
);
