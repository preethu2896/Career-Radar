import { it, expect, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { writeCatalogueSnapshot } from "../supabase/functions/_shared/catalogueWriter.js";
import { rebuildPublicCatalogue } from "../supabase/functions/_shared/publicHotBuilder.js";
import {
  bootstrapIncrementalModel,
  registerIncrementalSource,
  ingestIncrementalSource,
  finalizeIncremental,
  drainPurgeOutbox,
} from "../supabase/functions/_shared/incrementalCatalogue.js";
import { catalogueRead } from "../supabase/functions/_shared/publicCatalogue.js";
const opened: DatabaseSync[] = [];
afterEach(() => opened.splice(0).forEach((d) => d.close()));
const now = new Date("2026-12-03T10:00:00Z");
async function setup() {
  const db = new DatabaseSync(":memory:");
  opened.push(db);
  db.exec(readFileSync("catalogue/schema.sql", "utf8"));
  const log: string[] = [],
    execute = async (s: any) => {
      log.push(s.sql);
      return { rows: db.prepare(s.sql).all(...(s.args ?? [])) };
    },
    adapter: any = {
      execute,
      batch: async (ss: any[]) => {
        for (const s of ss) await execute(s);
      },
      transaction: async () => {
        db.exec("BEGIN IMMEDIATE");
        return {
          execute,
          batch: adapter.batch,
          commit: async () => db.exec("COMMIT"),
          rollback: async () => db.exec("ROLLBACK"),
        };
      },
    };
  db.prepare(
    "INSERT INTO catalogue_companies(id,name,name_key,profile_path,record_json,added_at,country,city)VALUES(?,?,?,?,?,?,?,?)",
  ).run(
    "c",
    "Actual Test Employer",
    "test",
    "/companies/test",
    JSON.stringify({ id: "c", name: "Actual Test Employer" }),
    now.toISOString(),
    "India",
    "Bengaluru",
  );
  db.prepare(
    "INSERT INTO catalogue_sources(id,provider,board_slug,company_id,official_url,next_due_at)VALUES(?,?,?,?,?,?)",
  ).run("s", "LEVER", "test", "c", "https://example.test", now.toISOString());
  const source = {
      id: "s",
      company_id: "c",
      company_name: "Actual Test Employer",
      provider: "LEVER",
      board_slug: "test",
    },
    jobs = Array.from({ length: 10 }, (_, i) => ({
      source_job_id: String(i),
      title: "C++ Python Engineer " + i,
      location: "Bengaluru, India",
      work_mode: "Onsite",
      employment_type: "Full-time",
      experience_requirement: null,
      description: "Build reliable software.",
      skills: ["Python"],
      source_url: "https://example.test/" + i,
      application_url: "https://example.test/" + i,
      published_at: now.toISOString(),
    }));
  await writeCatalogueSnapshot(adapter, source, jobs, now.toISOString());
  await rebuildPublicCatalogue(adapter, { now });
  await bootstrapIncrementalModel(adapter, now);
  await registerIncrementalSource(adapter, "s");
  log.length = 0;
  return { db, adapter, log, source, jobs };
}
it("unchanged finalize reads only two singleton/queue paths and writes nothing; scheduled bootstrap is forbidden", async () => {
  const f = await setup(),
    before = f.db.prepare("SELECT total_changes() AS n").get()!.n;
  expect(await finalizeIncremental(f.adapter, { now })).toMatchObject({
    changed: 0,
    writes: 0,
  });
  expect(f.db.prepare("SELECT total_changes() AS n").get()!.n).toBe(before);
  expect(f.log).toHaveLength(2);
  await expect(
    rebuildPublicCatalogue(f.adapter, { scheduled: true }),
  ).rejects.toThrow("BOOTSTRAP_FORBIDDEN");
});
it("heartbeat refresh keeps job rows untouched and public list/detail/company freshness correct", async () => {
  const f = await setup(),
    later = new Date(+now + 60 * 3600000);
  const r = await ingestIncrementalSource(f.adapter, f.source, f.jobs, later);
  expect(r.changed).toBe(0);
  expect(
    f.log.some((s) =>
      /^(INSERT INTO|UPDATE|DELETE FROM) (public_jobs|catalogue_jobs)\b/.test(
        s,
      ),
    ),
  ).toBe(false);
  await finalizeIncremental(f.adapter, { now: later });
  const clock = new Date(+now + 74 * 3600000),
    adapter = { ...f.adapter, publicIncremental: true };
  const list = await catalogueRead(
    adapter,
    new URL("https://test/?action=jobs"),
    clock,
  );
  expect(list.total).toBe(10);
  expect(
    (
      await catalogueRead(
        adapter,
        new URL("https://test/?action=job&id=" + list.rows[0].id),
        clock,
      )
    ).job,
  ).toBeTruthy();
  expect(
    (
      await catalogueRead(
        adapter,
        new URL("https://test/?action=company&id=c"),
        clock,
      )
    ).company.liveJobCount,
  ).toBe(10);
});
it("changes only deltas, preserves first-miss visibility and closes after the second successful miss", async () => {
  const f = await setup(),
    jobs = f.jobs.slice(1);
  jobs[0]!.title = "C# .NET Engineer";
  await ingestIncrementalSource(
    f.adapter,
    f.source,
    jobs,
    new Date(+now + 12 * 3600000),
  );
  await finalizeIncremental(f.adapter, { now: new Date(+now + 12 * 3600000) });
  expect(
    f.db
      .prepare(
        "SELECT status,missing_checks FROM catalogue_jobs WHERE source_job_id='0'",
      )
      .get(),
  ).toEqual({ status: "OPEN", missing_checks: 1 });
  expect(f.db.prepare("SELECT count(*) AS n FROM public_jobs").get()!.n).toBe(
    10,
  );
  await ingestIncrementalSource(
    f.adapter,
    f.source,
    jobs,
    new Date(+now + 24 * 3600000),
  );
  await finalizeIncremental(f.adapter, { now: new Date(+now + 24 * 3600000) });
  expect(
    f.db
      .prepare("SELECT status FROM catalogue_jobs WHERE source_job_id='0'")
      .get()!.status,
  ).toBe("CLOSED");
  expect(f.db.prepare("SELECT count(*) AS n FROM public_jobs").get()!.n).toBe(
    9,
  );
  const result = await catalogueRead(
    { ...f.adapter, publicIncremental: true },
    new URL("https://test/?action=jobs&query=c%23"),
    new Date(+now + 24 * 3600000),
  );
  expect(result.total).toBe(1);
});
it("retains failed purge work, alerts once, then removes it only after successful retry", async () => {
  const f = await setup();
  await f.adapter.execute({
    sql: "INSERT INTO public_purge_outbox(id,next_at)VALUES(?,?)",
    args: ["g", now.toISOString()],
  });
  let notices = 0;
  expect(
    await drainPurgeOutbox(
      f.adapter,
      async () => {
        throw Error("outage");
      },
      async () => {
        notices++;
      },
      now,
    ),
  ).toMatchObject({ failed: 1 });
  expect(notices).toBe(1);
  expect(
    f.db.prepare("SELECT attempts FROM public_purge_outbox").get()!.attempts,
  ).toBe(1);
  await drainPurgeOutbox(
    f.adapter,
    async () => {},
    async () => {
      notices++;
    },
    new Date(+now + 10000),
  );
  expect(
    f.db.prepare("SELECT count(*) AS n FROM public_purge_outbox").get()!.n,
  ).toBe(0);
  expect(notices).toBe(1);
});
it("enforces the 5,000-job cap before touching raw jobs and invokes the cap alert", async () => {
  const f = await setup();
  const { expandPublicIndex, compressPublicIndex } =
    await import("../supabase/functions/_shared/publicIndexCodec.js");
  const bundle = JSON.parse(
      await expandPublicIndex(
        String(
          f.db
            .prepare("SELECT bundle FROM public_incremental_state WHERE id=1")
            .get()!.bundle,
        ),
      ),
    ),
    sample: any = Object.values(bundle.jobs)[0];
  for (let i = Object.keys(bundle.jobs).length; i < 5000; i++)
    bundle.jobs["unit-cap-" + i] = {
      ...sample,
      record: { ...sample.record, id: "unit-cap-" + i },
    };
  f.db
    .prepare("UPDATE public_incremental_state SET bundle=? WHERE id=1")
    .run(await compressPublicIndex(JSON.stringify(bundle)));
  let alerts = 0;
  const before = f.db.prepare("SELECT count(*) AS n FROM catalogue_jobs").get()!
    .n;
  await expect(
    ingestIncrementalSource(
      f.adapter,
      f.source,
      [...f.jobs, { ...f.jobs[0]!, source_job_id: "new-over-cap" }],
      new Date(+now + 1000),
      async () => {
        alerts++;
      },
    ),
  ).rejects.toThrow("ELIGIBLE_LAUNCH_CAP_EXCEEDED");
  expect(alerts).toBe(1);
  expect(
    f.db.prepare("SELECT count(*) AS n FROM catalogue_jobs").get()!.n,
  ).toBe(before);
  expect(
    f.db.prepare("SELECT count(*) AS n FROM public_pending_jobs").get()!.n,
  ).toBe(0);
});
it("does not publish private founder fields when a company has a changed role", async () => {
  const f = await setup();
  f.db
    .prepare("UPDATE catalogue_companies SET record_json=? WHERE id=?")
    .run(
      JSON.stringify({
        name: "Actual Test Employer",
        founders: ["Private founder"],
        founderEmail: "private@example.test",
        officeAddress: "Private office address",
      }),
      "c",
    );
  const jobs = structuredClone(f.jobs);
  jobs[0]!.title = "Updated Python Engineer";
  await ingestIncrementalSource(
    f.adapter,
    f.source,
    jobs,
    new Date(+now + 1000),
  );
  await finalizeIncremental(f.adapter, { now: new Date(+now + 1000) });
  const result = await catalogueRead(
    { ...f.adapter, publicIncremental: true },
    new URL("https://test/?action=company&id=c"),
    new Date(+now + 1000),
  );
  expect(JSON.stringify(result)).not.toContain("Private founder");
  expect(JSON.stringify(result)).not.toContain("Private office");
  expect(JSON.stringify(result)).not.toContain("private@example");
});
it("sorts recently checked roles using source heartbeats without rewriting jobs", async () => {
  const f = await setup();
  f.db
    .prepare(
      "INSERT INTO catalogue_sources(id,provider,board_slug,company_id,official_url,next_due_at)VALUES(?,?,?,?,?,?)",
    )
    .run(
      "s2",
      "LEVER",
      "other",
      "c",
      "https://example.test",
      now.toISOString(),
    );
  await registerIncrementalSource(f.adapter, "s2");
  const second = { ...f.source, id: "s2", board_slug: "other" },
    job = { ...f.jobs[0]!, source_job_id: "other" };
  await ingestIncrementalSource(
    f.adapter,
    second,
    [job],
    new Date(+now + 1000),
  );
  await finalizeIncremental(f.adapter, { now: new Date(+now + 1000) });
  const adapter = { ...f.adapter, publicIncremental: true };
  expect(
    (
      await catalogueRead(
        adapter,
        new URL("https://test/?action=jobs"),
        new Date(+now + 1000),
      )
    ).rows[0].source_id,
  ).toBe("s2");
  await ingestIncrementalSource(
    f.adapter,
    f.source,
    f.jobs,
    new Date(+now + 2000),
  );
  await finalizeIncremental(f.adapter, { now: new Date(+now + 2000) });
  expect(
    (
      await catalogueRead(
        adapter,
        new URL("https://test/?action=jobs"),
        new Date(+now + 2000),
      )
    ).rows[0].source_id,
  ).toBe("s");
});
it("re-admits unchanged genuine jobs after expiry, with freshness hidden until finalize", async () => {
  const f = await setup(),
    later = new Date(+now + 73 * 3600000);
  await finalizeIncremental(f.adapter, { now: later });
  expect(f.db.prepare("SELECT count(*) AS n FROM public_jobs").get()!.n).toBe(
    0,
  );
  f.log.length = 0;
  const result = await ingestIncrementalSource(
    f.adapter,
    f.source,
    f.jobs,
    new Date(+later + 1000),
  );
  expect(result.changed).toBe(10);
  expect(result.jobWrites).toBe(0);
  const adapter = { ...f.adapter, publicIncremental: true };
  expect(
    (
      await catalogueRead(
        adapter,
        new URL("https://test/?action=jobs"),
        new Date(+later + 1000),
      )
    ).total,
  ).toBe(0);
  await finalizeIncremental(f.adapter, { now: new Date(+later + 1000) });
  expect(
    (
      await catalogueRead(
        adapter,
        new URL("https://test/?action=jobs"),
        new Date(+later + 1000),
      )
    ).total,
  ).toBe(10);
  expect(
    f.db.prepare("SELECT count(*) AS n FROM catalogue_jobs").get()!.n,
  ).toBe(10);
});
