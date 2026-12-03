import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  ListObjectsV2Command,
  HeadObjectCommand,
  DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { meteredCatalogueWriter } from "../supabase/functions/_shared/catalogueWriteTransport.ts";
import { reportOriginUsage } from "../supabase/functions/_shared/catalogueUsageReporter.ts";
import { localHrana } from "./localHrana.ts";
import {
  bootstrapBackupReplica,
  dailyIncrementalBackup,
  restoreBackupReplica,
} from "./incrementalBackup.ts";
const arg = (k: string) => {
    const i = process.argv.indexOf(k);
    return i < 0 ? undefined : process.argv[i + 1];
  },
  production = process.argv.includes("--production"),
  endpoint = production ? process.env.TURSO_DATABASE_URL : arg("--endpoint"),
  replica = arg("--replica"),
  out = arg("--output-dir"),
  day = arg("--day") ?? new Date().toISOString().slice(0, 10),
  scheduled = process.argv.includes("--scheduled");
if (!endpoint || !replica || !out)
  throw Error("LOCAL_ENDPOINT_REPLICA_AND_OUTPUT_REQUIRED");
if (production && day !== new Date().toISOString().slice(0, 10))
  throw Error("PRODUCTION_BACKUP_DAY_MUST_BE_TODAY");
if (scheduled && process.argv.includes("--bootstrap"))
  throw Error("SCHEDULED_BOOTSTRAP_FORBIDDEN");
const db = production
    ? meteredCatalogueWriter(endpoint, process.env.TURSO_AUTH_TOKEN!)
    : localHrana(endpoint),
  env = process.env;
if (production) {
  const original = db.execute;
  db.execute = (s: any) => {
    const sql = typeof s === "string" ? s : s.sql;
    if (
      !/^(SELECT|BEGIN|COMMIT|ROLLBACK)\b/i.test(sql.trim()) ||
      /\bcatalogue_(jobs|companies|sources)\b/i.test(sql)
    )
      throw Error("BACKUP_SOURCE_IS_READ_ONLY");
    return original(s);
  };
  db.batch = async () => {
    throw Error("BACKUP_BATCH_MUTATIONS_DISABLED");
  };
}
let client: S3Client | undefined;
const Bucket = env.ARCHIVE_S3_BUCKET;
function storage() {
  if (client) return client;
  if (
    !env.ARCHIVE_S3_ENDPOINT ||
    !Bucket ||
    !env.ARCHIVE_S3_ACCESS_KEY_ID ||
    !env.ARCHIVE_S3_SECRET_ACCESS_KEY
  )
    throw Error("PRIVATE_S3_CONFIGURATION_REQUIRED");
  client = new S3Client({
    endpoint: env.ARCHIVE_S3_ENDPOINT,
    region: env.ARCHIVE_S3_REGION || "auto",
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.ARCHIVE_S3_ACCESS_KEY_ID,
      secretAccessKey: env.ARCHIVE_S3_SECRET_ACCESS_KEY,
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
  });
  return client;
}
try {
  await mkdir(out, { recursive: true });
  if (process.argv.includes("--restore-latest")) {
    try {
      await stat(replica);
    } catch (e: any) {
      if (e.code !== "ENOENT") throw e;
      const s3 = storage(),
        listing = await s3.send(
          new ListObjectsV2Command({ Bucket, Prefix: "hot-daily/" }),
        ),
        latest = (listing.Contents ?? [])
          .filter((o) =>
            /^hot-daily\/[0-9-]{10}\/catalogue\.jsonl\.gz$/.test(o.Key ?? ""),
          )
          .sort((a, b) => b.Key!.localeCompare(a.Key!))[0];
      if (!latest) throw Error("EXPLICIT_BACKUP_BOOTSTRAP_REQUIRED");
      const object = await s3.send(
          new GetObjectCommand({ Bucket, Key: latest.Key }),
        ),
        file = join(out, "previous-daily.jsonl.gz");
      await pipeline(
        object.Body as any,
        createWriteStream(file, { flags: "wx", mode: 0o600 }),
      );
      if (!object.Metadata?.sha256) throw Error("REMOTE_CHECKSUM_REQUIRED");
      await writeFile(file + ".sha256", object.Metadata.sha256 + "\n", {
        mode: 0o600,
      });
      await restoreBackupReplica(file, replica);
    }
  }
  if (process.argv.includes("--bootstrap"))
    await bootstrapBackupReplica(db, replica);
  const file = join(out, "hot-" + day + ".jsonl.gz"),
    report = await dailyIncrementalBackup(db, replica, file, day);
  let uploaded = false,
    pruned = 0;
  if (process.argv.includes("--upload")) {
    const s3 = storage(),
      bytes = await readFile(file),
      checksum = createHash("sha256").update(bytes).digest("hex"),
      Key = "hot-daily/" + day + "/catalogue.jsonl.gz";
    let old;
    try {
      old = await s3.send(new HeadObjectCommand({ Bucket, Key }));
    } catch (e: any) {
      if (e.$metadata?.httpStatusCode !== 404)
        throw Error("BACKUP_HEAD_FAILED");
    }
    if (old && old.Metadata?.sha256 !== checksum)
      throw Error("DAILY_BACKUP_ALREADY_EXISTS_WITH_DIFFERENT_CHECKSUM");
    if (!old)
      await s3.send(
        new PutObjectCommand({
          Bucket,
          Key,
          Body: bytes,
          ContentType: "application/gzip",
          Metadata: { sha256: checksum },
        }),
      );
    const verified = await s3.send(new HeadObjectCommand({ Bucket, Key }));
    if (
      verified.Metadata?.sha256 !== checksum ||
      verified.ContentLength !== bytes.length
    )
      throw Error("DAILY_BACKUP_VERIFY_FAILED");
    uploaded = true;
    const listing = await s3.send(
        new ListObjectsV2Command({ Bucket, Prefix: "hot-daily/" }),
      ),
      older = (listing.Contents ?? [])
        .filter((o) =>
          /^hot-daily\/[0-9-]{10}\/catalogue\.jsonl\.gz$/.test(o.Key ?? ""),
        )
        .sort((a, b) => b.Key!.localeCompare(a.Key!))
        .slice(7);
    if (older.length) {
      await s3.send(
        new DeleteObjectsCommand({
          Bucket,
          Delete: { Objects: older.map((o) => ({ Key: o.Key })) },
        }),
      );
      pruned = older.length;
    }
  }
  if (production)
    await reportOriginUsage(
      {
        requestId: crypto.randomUUID(),
        at: new Date().toISOString(),
        action: "backup",
        rowsRead: db.rowsRead,
      },
      { get: (k) => process.env[k] },
    );
  console.log(
    JSON.stringify({
      ...report,
      uploaded,
      pruned,
      retention: "7 daily hot backups; historical prefix never touched",
      sourceRowsRead: db.rowsRead,
      sourceRowsWritten: db.rowsWritten,
      updatesEnabled: false,
    }),
  );
} finally {
  await db.close();
}
