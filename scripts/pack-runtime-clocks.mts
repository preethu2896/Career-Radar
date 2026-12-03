import { localHrana } from "./localHrana.ts";
import { compressPublicIndex } from "../supabase/functions/_shared/publicIndexCodec.ts";
const db = localHrana(process.argv[2]!);
try {
  const cols = (
    await db.execute({ sql: "PRAGMA table_info(public_incremental_runtime)" })
  ).rows;
  if (!cols.some((c) => c.name === "packed_clocks"))
    await db.execute({
      sql: "ALTER TABLE public_incremental_runtime ADD COLUMN packed_clocks TEXT NOT NULL DEFAULT '{}'",
    });
  if (!cols.some((c) => c.name === "pending_clocks"))
    await db.execute({
      sql: "ALTER TABLE public_incremental_runtime ADD COLUMN pending_clocks TEXT NOT NULL DEFAULT '{}'",
    });
  const r = (
    await db.execute({
      sql: "SELECT clocks FROM public_incremental_runtime WHERE id=1",
    })
  ).rows[0];
  if (r)
    await db.execute({
      sql: "UPDATE public_incremental_runtime SET packed_clocks=? WHERE id=1",
      args: [await compressPublicIndex(r.clocks)],
    });
  console.log(
    JSON.stringify({
      explicitLocalCompatibilityMigration: true,
      rowsRead: db.rowsRead,
      rowsWritten: db.rowsWritten,
      productionRequests: 0,
    }),
  );
} finally {
  await db.close();
}
