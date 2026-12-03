import { afterEach, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { legacyCatalogueRead as catalogueRead } from "./helpers/legacyCatalogue.js";
import { readPreparedFilterCounts } from "../supabase/functions/_shared/catalogueFilterCounts.js";
import { writeCatalogueSnapshot } from "../supabase/functions/_shared/catalogueWriter.js";

const now = "2026-12-02T06:14:23.000Z";
const migration = () =>
  readFileSync("catalogue/migrations/20261202_filter_counts.sql", "utf8");
const databases: DatabaseSync[] = [];
afterEach(() => databases.splice(0).forEach((db) => db.close()));
async function setup() {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec(readFileSync("catalogue/schema.sql", "utf8"));
  const statements: any[] = [];
  const execute = async (s: any) => {
    statements.push(s);
    return { rows: db.prepare(s.sql).all(...(s.args ?? [])) };
  };
  const adapter = {
    execute,
    transaction: async () => {
      db.exec("BEGIN");
      return {
        execute,
        batch: async (ss: any[]) => {
          for (const s of ss) await execute(s);
        },
        commit: async () => db.exec("COMMIT"),
        rollback: async () => db.exec("ROLLBACK"),
      };
    },
  };
  const sources: any[] = [];
  const jobs: any[][] = [];
  const ages = [
    null,
    -0.2,
    0,
    0.4,
    0.999,
    1,
    1.001,
    6.5,
    7,
    7.1,
    29.9,
    30,
    30.1,
    60,
  ];
  for (let s = 0; s < 3; s++) {
    const id = "fixture-" + s;
    db.prepare(
      "INSERT INTO catalogue_companies(id,name,name_key,profile_path,record_json,added_at) VALUES(?,?,?,?,?,?)",
    ).run(id, id, id, "/" + id, JSON.stringify({ id, name: id }), now);
    db.prepare(
      "INSERT INTO catalogue_sources(id,provider,board_slug,company_id,official_url,last_success_at,next_due_at) VALUES(?,?,?,?,?,?,?)",
    ).run(id, "LEVER", id, id, "https://example.invalid/" + id, now, now);
    const source = {
      id,
      company_id: id,
      company_name: id,
      provider: "LEVER",
      board_slug: id,
    };
    const postings = Array.from({ length: 56 }, (_, i) => ({
      source_job_id: String(i),
      title: i % 5 === 0 ? "Software Intern" : "Python Engineer",
      location: i % 2 ? "Bengaluru India" : "London United Kingdom",
      work_mode: ["Remote", "Onsite", "Hybrid", null][i % 4] ?? null,
      employment_type: i % 5 === 0 ? "Internship" : "Full-time",
      experience_requirement:
        i % 3 === 0 ? "Freshers welcome" : "3 years of experience",
      description: "Company-stated requirements",
      skills: ["Python"],
      source_url: "https://example.invalid/job/" + id + "/" + i,
      application_url: "https://example.invalid/apply/" + id + "/" + i,
      published_at:
        ages[i % ages.length] === null
          ? null
          : new Date(
              Date.parse(now) - ages[i % ages.length]! * 86400000,
            ).toISOString(),
    }));
    await writeCatalogueSnapshot(adapter, source, postings, now);
    sources.push(source);
    jobs.push(postings);
  }
  // Backfill existing records as the eventual live migration will do.
  db.exec(migration());
  const read = async (
    query: string,
    prepared = true,
    clock = now,
  ): Promise<any> =>
    catalogueRead(
      { execute, dailyCounts: true, filterCounts: prepared },
      new URL("https://fixture.invalid/?" + query),
      new Date(clock),
    );
  return { db, adapter, read, statements, sources, jobs };
}
it("matches legacy counts and rows across workplace/experience combinations and rolling date boundaries", async () => {
  const { read, db, adapter } = await setup();
  db.prepare(
    "UPDATE catalogue_sources SET last_success_at='2026-01-01' WHERE id='fixture-1'",
  ).run();
  db.prepare(
    "UPDATE catalogue_sources SET enabled=0 WHERE id='fixture-2'",
  ).run();
  for (const clock of [
    now,
    "2026-12-02T23:59:59.000Z",
    "2026-12-03T00:00:01.000Z",
  ]) {
    for (const work of ["Remote", "Onsite", "Hybrid", "Unknown"])
      for (const experience of ["", "freshers", "internship"]) {
        const query = new URLSearchParams({
          workMode: work,
          experience,
        }).toString();
        const actual = await read(query, true, clock),
          expected = await read(query, false, clock);
        expect(actual.total).toBe(expected.total);
        expect(actual.postedCounts).toEqual(expected.postedCounts);
        if (experience !== "freshers") {
          const rawPrepared = await readPreparedFilterCounts(
            adapter,
            { work, experience },
            new Date(clock),
          );
          expect(rawPrepared.counts).toEqual(expected.postedCounts);
        }
        expect(actual.rows.map((r: any) => r.id)).toEqual(
          expected.rows.map((r: any) => r.id),
        );
      }
  }
});
it("maintains summaries across changes, closing/reopening, deletion and transaction rollback", async () => {
  const { read, db } = await setup();
  const id = String(
    db
      .prepare(
        "SELECT id FROM catalogue_jobs WHERE source_id='fixture-0' AND source_job_id='0'",
      )
      .get()!.id,
  );
  async function same() {
    for (const q of [
      "workMode=Remote",
      "experience=freshers",
      "experience=internship&workMode=Onsite",
    ])
      expect((await read(q)).postedCounts).toEqual(
        (await read(q, false)).postedCounts,
      );
  }
  await same();
  db.prepare(
    "UPDATE catalogue_jobs SET work_mode='Onsite',accepts_freshers=0,internship=0,published_at=? WHERE id=?",
  ).run(now, id);
  await same();
  for (const status of ["UNKNOWN", "CLOSED", "OPEN"]) {
    db.prepare("UPDATE catalogue_jobs SET status=? WHERE id=?").run(status, id);
    await same();
  }
  db.prepare(
    "UPDATE catalogue_jobs SET source_id='fixture-1',source_job_id='moved',company_id='fixture-1' WHERE id=?",
  ).run(id);
  await same();
  const before = db
    .prepare(
      "SELECT * FROM catalogue_filter_counts ORDER BY source_id,work_mode,internship",
    )
    .all();
  db.exec("BEGIN");
  db.prepare("UPDATE catalogue_jobs SET work_mode='Remote' WHERE id=?").run(id);
  db.exec("ROLLBACK");
  expect(
    db
      .prepare(
        "SELECT * FROM catalogue_filter_counts ORDER BY source_id,work_mode,internship",
      )
      .all(),
  ).toEqual(before);
  db.prepare("DELETE FROM catalogue_jobs WHERE id=?").run(id);
  await same();
  expect(
    db.prepare("SELECT n FROM catalogue_filter_counts WHERE n<=0").all(),
  ).toEqual([]);
  expect(
    db.prepare("SELECT n FROM catalogue_filter_days WHERE n<=0").all(),
  ).toEqual([]);
});
it("is idempotent and stays in sync with the actual snapshot writer", async () => {
  const { db, read, adapter, sources, jobs } = await setup();
  const before = db
    .prepare(
      "SELECT * FROM catalogue_filter_counts ORDER BY source_id,work_mode,internship",
    )
    .all();
  db.exec(migration());
  expect(
    db
      .prepare(
        "SELECT * FROM catalogue_filter_counts ORDER BY source_id,work_mode,internship",
      )
      .all(),
  ).toEqual(before);
  await writeCatalogueSnapshot(adapter, sources[0], jobs[0]!.slice(5), now);
  expect((await read("workMode=Remote")).postedCounts).toEqual(
    (await read("workMode=Remote", false)).postedCounts,
  );
  await writeCatalogueSnapshot(adapter, sources[0], jobs[0]!, now);
  expect((await read("experience=freshers")).postedCounts).toEqual(
    (await read("experience=freshers", false)).postedCounts,
  );
});
it("uses prepared summaries for common filters but retains exact text/location/company matching", async () => {
  const { read, statements } = await setup();
  statements.length = 0;
  await read("workMode=Remote");
  expect(
    statements.some((s) => s.sql.includes("catalogue_filter_counts")),
  ).toBe(true);
  expect(statements.some((s) => s.sql.includes("catalogue_filter_days"))).toBe(
    true,
  );
  expect(statements.some((s) => /count\(\*\)/i.test(s.sql))).toBe(false);
  for (const q of [
    "query=Python&workMode=Remote",
    "location=Bangalore&experience=freshers",
    "companyId=fixture-0&workMode=Remote",
    "workMode=Onsite&experience=freshers",
  ]) {
    statements.length = 0;
    const actual = await read(q),
      expected = await read(q, false);
    expect(actual).toEqual(expected);
    expect(
      statements.some((s) => s.sql.includes("catalogue_filter_counts")),
    ).toBe(false);
  }
});
it("drives ordinary text/location searches from matching row IDs rather than source-wide job ranges", async () => {
  const { db, read, statements } = await setup();
  for (const q of [
    "query=Python",
    "query=Python&workMode=Remote",
    "query=Python&experience=freshers",
    "location=Bangalore",
  ]) {
    statements.length = 0;
    await read(q);
    const plans = statements
      .filter((s) => s.sql.includes("catalogue_jobs_fts"))
      .flatMap((s) =>
        db
          .prepare("EXPLAIN QUERY PLAN " + s.sql)
          .all(...(s.args ?? []))
          .map((r) => String(r.detail)),
      );
    expect(
      plans.some((p) =>
        /SEARCH j USING INTEGER PRIMARY KEY \(rowid=\?\)/.test(p),
      ),
    ).toBe(true);
    expect(
      plans.some((p) =>
        /SEARCH j USING (?:COVERING )?INDEX \S+ \(source_id=\? AND status=\?\)/.test(
          p,
        ),
      ),
    ).toBe(false);
  }
});

it("rejects drift before committing an ingest", async () => {
  const { db, adapter, sources, jobs } = await setup();
  db.exec(
    "UPDATE catalogue_filter_counts SET n=n+1 WHERE source_id='fixture-0'",
  );
  await expect(
    writeCatalogueSnapshot(adapter, sources[0], jobs[0]!, now),
  ).rejects.toThrow("FILTER_COUNTS_DRIFT");
});
it("indexes real language aliases for future ingests", async () => {
  const { db, adapter, sources, jobs } = await setup();
  const role = {
    ...jobs[0]![0],
    source_job_id: "language-role",
    title: "C++ C# .NET Engineer",
    description: "C++ C# .NET",
    skills: ["C++", "C#", ".NET"],
  };
  await writeCatalogueSnapshot(adapter, sources[0], [...jobs[0]!, role], now);
  for (const query of ["c++", "cpp", "c#", "csharp", ".net", "dotnet"]) {
    const result: any = await catalogueRead(
      {
        execute: async (s: any) => ({
          rows: db.prepare(s.sql).all(...(s.args ?? [])),
        }),
        dailyCounts: true,
        filterCounts: true,
        searchAliases: true,
      },
      new URL(
        "https://test.invalid/?action=jobs&query=" + encodeURIComponent(query),
      ),
      new Date(now),
    );
    expect(result.rows.map((r: any) => r.title)).toContain(role.title);
  }
});

it("bounds alias searches by verified sources before probing historical FTS matches", async () => {
  const { db, adapter, sources, jobs } = await setup();
  const role = {
    ...jobs[0]![0],
    source_job_id: "cpp",
    title: "C++ Engineer",
    skills: ["C++"],
  };
  await writeCatalogueSnapshot(adapter, sources[0], [...jobs[0]!, role], now);
  const statements: any[] = [];
  const result: any = await catalogueRead(
    {
      execute: async (s: any) => {
        statements.push(s);
        return { rows: db.prepare(s.sql).all(...(s.args ?? [])) };
      },
      searchAliases: true,
      dailyCounts: true,
      filterCounts: true,
    },
    new URL("https://test.invalid/?action=jobs&query=c%2B%2B"),
    new Date(now),
  );
  expect(result.rows.map((r: any) => r.title)).toContain(role.title);
  const queries = statements.filter((s) =>
    s.sql.includes("catalogue_jobs_fts"),
  );
  expect(queries.length).toBeGreaterThan(0);
  for (const s of queries) {
    expect(s.sql).toContain(
      "EXISTS (SELECT 1 FROM catalogue_jobs_fts WHERE rowid=j.rowid",
    );
    const plans = db
      .prepare("EXPLAIN QUERY PLAN " + s.sql)
      .all(...s.args)
      .map((r: any) => String(r.detail));
    expect(plans.some((p) => p.includes("catalogue_job_source_order"))).toBe(
      true,
    );
    expect(plans.some((p) => /SCAN j(?: |$)/.test(p))).toBe(false);
  }
});
