import { localHrana } from "./localHrana.ts";
import { meteredCatalogueWriter } from "../supabase/functions/_shared/catalogueWriteTransport.ts";
import {
  bootstrapIncrementalModel,
  registerIncrementalSource,
} from "../supabase/functions/_shared/incrementalCatalogue.ts";
import { reportOriginUsage } from "../supabase/functions/_shared/catalogueUsageReporter.ts";
const action = process.argv[2],
  arg = (k: string) => {
    const i = process.argv.indexOf(k);
    return i < 0 ? undefined : process.argv[i + 1];
  },
  prod = process.argv.includes("--production");
if (process.argv.includes("--scheduled"))
  throw Error("ADMIN_BOOTSTRAP_FORBIDDEN_IN_SCHEDULED_PATH");
if (!["bootstrap", "register", "status"].includes(action!))
  throw Error("USE_BOOTSTRAP_REGISTER_OR_STATUS");
const target = prod ? process.env.TURSO_DATABASE_URL : arg("--endpoint");
if (!target) throw Error("DATABASE_CONFIGURATION_REQUIRED");
const db = prod
  ? meteredCatalogueWriter(target, process.env.TURSO_AUTH_TOKEN!)
  : localHrana(target);
try {
  let result;
  if (action === "bootstrap") result = await bootstrapIncrementalModel(db);
  else if (action === "register") {
    const ids = (arg("--sources") ?? "").split(",").filter(Boolean);
    if (!ids.length) throw Error("EXPLICIT_SOURCE_IDS_REQUIRED");
    result = [];
    for (const id of ids) result.push(await registerIncrementalSource(db, id));
  } else
    result = (
      await db.execute({
        sql: "SELECT id FROM public_source_checkpoints ORDER BY id LIMIT 201",
      })
    ).rows;
  if (prod)
    await reportOriginUsage(
      {
        requestId: crypto.randomUUID(),
        at: new Date().toISOString(),
        action: action === "bootstrap" ? "bootstrap" : "register",
        rowsRead: db.rowsRead,
      },
      { get: (k) => process.env[k] },
    );
  console.log(
    JSON.stringify({
      action,
      result,
      production: prod,
      rowsRead: db.rowsRead,
      rowsWritten: db.rowsWritten,
      updatesEnabled: false,
      scheduleInstalled: false,
    }),
  );
} finally {
  await db.close();
}
