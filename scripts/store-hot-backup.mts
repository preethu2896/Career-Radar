import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { put, head } from "@vercel/blob";
const file = process.argv[2];
if (!file) throw Error("HOT_BACKUP_FILE_REQUIRED");
const bytes = await readFile(file),
  checksum = createHash("sha256").update(bytes).digest("hex"),
  expected = (await readFile(file + ".sha256", "utf8")).trim(),
  restore = JSON.parse(await readFile(file + ".restore.json", "utf8"));
if (
  checksum !== expected ||
  !restore.restorePassed ||
  restore.checksum !== checksum
)
  throw Error("VERIFIED_RESTORE_REQUIRED");
const path = "catalogue-hot-backups/" + randomUUID() + "/catalogue.jsonl.gz";
const object = await put(path, bytes, {
  access: "private",
  addRandomSuffix: false,
  allowOverwrite: false,
  contentType: "application/gzip",
});
await put(path + ".sha256", checksum + "\n", {
  access: "private",
  addRandomSuffix: false,
  allowOverwrite: false,
});
const info = await head(object.url);
if (info.size !== bytes.length) throw Error("STORED_SIZE_MISMATCH");
console.log(
  JSON.stringify({
    kind: "eligible-hot-only",
    offTurso: true,
    private: true,
    bytes: bytes.length,
    checksum,
    restoreVerified: true,
    sevenCopyBytes: bytes.length * 7,
    retention: "run retain-catalogue-backups.mjs; keep last 7",
    historicalArchiveTouched: false,
  }),
);
