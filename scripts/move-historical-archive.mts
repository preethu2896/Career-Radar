import {
  S3Client,
  HeadObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { join } from "node:path";
import { fileHash, restoreArchive } from "./catalogue-maintenance.mjs";
const arg = (k: string) => {
    const i = process.argv.indexOf(k);
    return i < 0 ? undefined : process.argv[i + 1];
  },
  source = arg("--archive"),
  scratch = arg("--scratch");
if (!source || !scratch) throw Error("ARCHIVE_AND_SCRATCH_REQUIRED");
const sha = "9112b9e2f3b1b67f99b4fdc6af8d776614b1d0d052a63b88189fbc69022adc47",
  bytes = 685817808,
  env = process.env;
if (
  !env.ARCHIVE_S3_ENDPOINT ||
  !env.ARCHIVE_S3_BUCKET ||
  !env.ARCHIVE_S3_ACCESS_KEY_ID ||
  !env.ARCHIVE_S3_SECRET_ACCESS_KEY
)
  throw Error("R2_OR_B2_PRIVATE_CONFIGURATION_REQUIRED");
if ((await stat(source)).size !== bytes || (await fileHash(source)) !== sha)
  throw Error("LOCAL_ARCHIVE_CHECKSUM_FAILED");
const endpoint = new URL(env.ARCHIVE_S3_ENDPOINT);
if (endpoint.protocol !== "https:")
  throw Error("PRIVATE_HTTPS_STORAGE_REQUIRED");
const s3 = new S3Client({
    endpoint: endpoint.href,
    region: env.ARCHIVE_S3_REGION || "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.ARCHIVE_S3_ACCESS_KEY_ID,
      secretAccessKey: env.ARCHIVE_S3_SECRET_ACCESS_KEY,
    },
  }),
  Bucket = env.ARCHIVE_S3_BUCKET,
  Key = "historical-immutable/sha256-" + sha + "/catalogue.jsonl.gz";
let existing: any;
try {
  existing = await s3.send(new HeadObjectCommand({ Bucket, Key }));
} catch (e: any) {
  if (e.$metadata?.httpStatusCode !== 404) throw Error("ARCHIVE_HEAD_FAILED");
}
if (existing) {
  if (existing.Metadata?.sha256 !== sha || existing.ContentLength !== bytes)
    throw Error("IMMUTABLE_ARCHIVE_CONFLICT");
} else {
  try {
    await new Upload({
      client: s3,
      params: {
        Bucket,
        Key,
        Body: createReadStream(source),
        ContentType: "application/gzip",
        Metadata: {
          sha256: sha,
          retention: "immutable-application-no-overwrite",
        },
      },
      queueSize: 2,
      partSize: 8 * 1024 * 1024,
      leavePartsOnError: false,
    }).done();
  } catch {
    throw Error("ARCHIVE_UPLOAD_FAILED");
  }
}
await mkdir(scratch, { recursive: true });
const downloaded = join(scratch, "downloaded-archive.jsonl.gz"),
  restored = join(scratch, "restored-archive.sqlite");
for (const file of [downloaded, restored]) {
  try {
    await stat(file);
    throw Error("SCRATCH_TARGET_ALREADY_EXISTS");
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
  }
}
try {
  const object = await s3.send(new GetObjectCommand({ Bucket, Key }));
  await pipeline(
    object.Body as any,
    createWriteStream(downloaded, { flags: "wx", mode: 0o600 }),
  );
} catch {
  throw Error("ARCHIVE_DOWNLOAD_FAILED");
}
if ((await fileHash(downloaded)) !== sha)
  throw Error("REMOTE_ARCHIVE_CHECKSUM_FAILED");
const start = Date.now(),
  restore = await restoreArchive(downloaded, restored, {
    catalogue_jobs: 272227,
    catalogue_companies: 20513,
    catalogue_sources: 15142,
    catalogue_meta: 6,
  });
const report = {
  privateS3CompatibleStorage: true,
  immutableContentAddressedKey: true,
  bucketLockMustBeConfiguredSeparately: true,
  bytes,
  sha256: sha,
  downloadChecksumVerified: true,
  restoreMs: Date.now() - start,
  restore,
  productionDatabaseReads: 0,
  blobRemoved: false,
};
await s3.send(
  new PutObjectCommand({
    Bucket,
    Key: Key + ".sha256",
    Body: sha + "\n",
    ContentType: "text/plain",
  }),
);
await writeFile(
  join(scratch, "migration-verified.json"),
  JSON.stringify(report, null, 2),
  { mode: 0o600 },
);
if (process.argv.includes("--remove-blob-after-verified")) {
  const { del } = await import("@vercel/blob");
  const path = arg("--old-blob-path");
  if (
    !path ||
    !/^catalogue-backups\/[a-z0-9-]+\/catalogue\.jsonl\.gz$/.test(path)
  )
    throw Error("EXACT_OLD_BLOB_PATH_REQUIRED");
  await del(path);
  report.blobRemoved = true;
  await writeFile(
    join(scratch, "migration-verified.json"),
    JSON.stringify(report, null, 2),
    { mode: 0o600 },
  );
}
console.log(JSON.stringify(report));
