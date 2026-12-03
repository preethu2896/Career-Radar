import { rebuildPublicCatalogue } from "../supabase/functions/_shared/publicHotBuilder.ts";
import { localHrana } from "./localHrana.ts";
import { writeFile } from "node:fs/promises";
const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  const v = i < 0 ? undefined : process.argv[i + 1];
  return v && !v.startsWith("--") ? v : undefined;
};
if (!process.argv.includes("--endpoint"))
  throw Error(
    "Use --endpoint http://127.0.0.1:18080; remote rebuilds are deliberately blocked.",
  );
const db = localHrana(arg("--endpoint")!);
const clock = process.argv.includes("--clock")
  ? new Date(arg("--clock")!)
  : new Date();
const scenario = process.argv.includes("--local-scenario")
  ? Number(arg("--local-scenario"))
  : undefined;
if (scenario && ![5000, 20000, 50000, 50001].includes(scenario))
  throw Error("INVALID_SCENARIO");
try {
  const result = await rebuildPublicCatalogue(db, {
    onProgress: (e) => console.error(JSON.stringify(e)),
    now: clock,
    ...(scenario
      ? { localScenarioSize: scenario, localScenarioAuthorized: true }
      : {}),
  });
  const report = {
    ...result,
    rowsRead: db.rowsRead,
    rowsWritten: db.rowsWritten,
    responseBytes: db.responseBytes,
    localOnly: true,
    stressNotLiveVerified: !!scenario,
    productionRequests: 0,
  };
  if (process.argv.includes("--output"))
    await writeFile(arg("--output")!, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally {
  await db.close();
}
