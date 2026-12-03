import {
  compressDescription,
  expandDescription,
} from "../supabase/functions/_shared/descriptionCodec.js";
import { boardApiUrl } from "../supabase/functions/_shared/jobFeeds.js";
import { describe, it, expect, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { legacyCatalogueRead as catalogueRead } from "./helpers/legacyCatalogue.js";
import { writeCatalogueSnapshot } from "../supabase/functions/_shared/catalogueWriter.js";
const now = "2026-11-24T12:00:00.000Z";
let databases: DatabaseSync[] = [];
afterEach(() => {
  for (const db of databases) db.close();
  databases = [];
});
function setup() {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec(readFileSync("catalogue/schema.sql", "utf8"));
  db.prepare(
    "INSERT INTO catalogue_companies(id,name,name_key,profile_path,record_json,added_at) VALUES(?,?,?,?,?,?)",
  ).run(
    "company",
    "Real Company",
    "real company",
    "/jobs/india/bengaluru/real-company",
    JSON.stringify({ id: "company", name: "Real Company" }),
    now,
  );
  db.prepare(
    "INSERT INTO catalogue_sources(id,provider,board_slug,company_id,official_url,last_success_at,next_due_at) VALUES(?,?,?,?,?,?,?)",
  ).run(
    "source",
    "LEVER",
    "real",
    "company",
    "https://jobs.lever.co/real",
    now,
    now,
  );
  const execute = async (s: any) => ({
    rows: db.prepare(s.sql).all(...(s.args ?? [])),
  });
  const adapter: any = {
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
  return { db, adapter };
}
const source = {
  id: "source",
  company_id: "company",
  company_name: "Real Company",
  provider: "LEVER",
  board_slug: "real",
};
const posting = (id: string, extra: any = {}) => ({
  source_job_id: id,
  title: "Software Engineering Intern",
  location: "Bengaluru, India",
  work_mode: "Onsite",
  employment_type: "Internship",
  experience_requirement: "Freshers welcome",
  description: "Requirements\n- Python",
  skills: ["Python"],
  source_url: "https://jobs.lever.co/real/apply",
  application_url: "https://jobs.lever.co/real/apply",
  published_at: now,
  ...extra,
});
const read = (adapter: any, query = "") =>
  catalogueRead(
    adapter,
    new URL("https://example.com/?" + query),
    new Date(now),
  ) as Promise<any>;
describe("public worldwide catalogue", () => {
  it("does not mistake Indianapolis for the India location filter", async () => {
    const { adapter } = setup();
    await writeCatalogueSnapshot(
      adapter,
      source,
      [
        posting("india", { location: "Bengaluru, India" }),
        posting("indiana", { location: "Indianapolis, IN" }),
      ],
      now,
    );
    const rows = await read(adapter, "location=India");
    expect(rows.total).toBe(1);
    expect(rows.rows[0].location).toBe("Bengaluru, India");
  });
  it("counts posting windows relative to today rather than the last feed refresh", async () => {
    const { adapter } = setup();
    await writeCatalogueSnapshot(
      adapter,
      source,
      [posting("one", { published_at: "2026-11-23T20:00:00.000Z" })],
      now,
    );
    const result: any = await catalogueRead(
      adapter,
      new URL("https://test/?action=jobs"),
      new Date("2026-11-25T04:00:00.000Z"),
    );
    expect(result.total).toBe(1);
    expect(result.postedCounts["1"]).toBe(0);
    expect(result.postedCounts["7"]).toBe(1);
  });
  it("never presents an inactive duplicate-source detail as an open job", async () => {
    const { adapter, db } = setup();
    await writeCatalogueSnapshot(adapter, source, [posting("one")], now);
    const id = (await read(adapter)).rows[0].id;
    db.prepare("UPDATE catalogue_sources SET enabled=0").run();
    expect((await read(adapter, "action=job&id=" + id)).job).toBeNull();
  });
  it("rejects an expired or superseded update lease without changing jobs", async () => {
    const { adapter, db } = setup();
    db.prepare(
      "UPDATE catalogue_sources SET lease_owner=?,lease_expires_at=?",
    ).run("new-worker", new Date(Date.now() + 60000).toISOString());
    await expect(
      writeCatalogueSnapshot(
        adapter,
        { ...source, lease_owner: "old-worker" },
        [posting("one")],
        now,
      ),
    ).rejects.toThrow("SOURCE_LEASE_EXPIRED");
    expect(
      db.prepare("SELECT count(*) AS n FROM catalogue_jobs").get()?.n,
    ).toBe(0);
  });
  it("stores long descriptions compactly and returns exact international text", async () => {
    const text =
      "Responsibilities: develop software — Bengaluru, São Paulo, 東京.\n".repeat(
        100,
      );
    const encoded = await compressDescription(text);
    expect(encoded.length).toBeLessThan(text.length / 2);
    expect(await expandDescription(encoded)).toBe(text);
    const { adapter } = setup();
    await writeCatalogueSnapshot(
      adapter,
      source,
      [posting("one", { description: text })],
      now,
    );
    const id = (await read(adapter)).rows[0].id;
    expect((await read(adapter, "action=job&id=" + id)).job.description).toBe(
      text,
    );
  });
  it("supports real international account names without allowing URL path injection", () => {
    expect(
      boardApiUrl({
        id: "a",
        provider: "ASHBY",
        board_slug: "A1%20Garage",
        company_name: "A1 Garage",
        scope: "WORLDWIDE",
      }),
    ).toContain("/A1%20Garage");
    expect(
      boardApiUrl({
        id: "b",
        provider: "LEVER",
        board_slug: "company.io",
        company_name: "Company",
        scope: "WORLDWIDE",
      }),
    ).toContain("/company.io?");
    for (const name of ["../evil", "%2Fother", "company?redirect=evil"])
      expect(() =>
        boardApiUrl({
          id: "x",
          provider: "ASHBY",
          board_slug: name,
          company_name: "Company",
          scope: "WORLDWIDE",
        }),
      ).toThrow("INVALID_BOARD_SLUG");
  });
  it("retains distinct source IDs even when the apply URL is shared", async () => {
    const { adapter } = setup();
    await writeCatalogueSnapshot(
      adapter,
      source,
      [posting("one"), posting("two")],
      now,
    );
    expect((await read(adapter)).total).toBe(2);
  });
  it("pages metadata without downloading descriptions or private contacts", async () => {
    const { adapter } = setup();
    await writeCatalogueSnapshot(
      adapter,
      source,
      [posting("one"), posting("two")],
      now,
    );
    const page = await read(adapter, "limit=1");
    expect(page.rows).toHaveLength(1);
    expect(page.total).toBe(2);
    expect(page.rows[0].description).toBeNull();
    expect(page.rows[0].contact_email).toBeNull();
    expect((await read(adapter, "limit=1&offset=1")).rows[0].id).not.toBe(
      page.rows[0].id,
    );
  });
  it("preserves IDs and original dates across refreshes", async () => {
    const { adapter } = setup();
    await writeCatalogueSnapshot(adapter, source, [posting("one")], now);
    const before = (await read(adapter)).rows[0];
    const result = await writeCatalogueSnapshot(
      adapter,
      source,
      [posting("one")],
      now,
    );
    expect(result.changed).toBe(0);
    expect((await read(adapter)).rows[0]).toMatchObject({
      id: before.id,
      first_seen_at: before.first_seen_at,
      published_at: before.published_at,
    });
  });
  it("hides missing jobs and closes only after two complete snapshots", async () => {
    const { adapter, db } = setup();
    await writeCatalogueSnapshot(adapter, source, [posting("one")], now);
    await writeCatalogueSnapshot(adapter, source, [], now);
    expect((await read(adapter)).total).toBe(0);
    expect(db.prepare("SELECT status FROM catalogue_jobs").get()?.status).toBe(
      "UNKNOWN",
    );
    await writeCatalogueSnapshot(adapter, source, [], now);
    expect(db.prepare("SELECT status FROM catalogue_jobs").get()?.status).toBe(
      "CLOSED",
    );
  });
  it("supports normalized search and explicit internship filters", async () => {
    const { adapter } = setup();
    await writeCatalogueSnapshot(adapter, source, [posting("one")], now);
    expect(
      (
        await read(
          adapter,
          "query=python&location=Bangalore&experience=internship",
        )
      ).total,
    ).toBe(1);
    expect((await read(adapter, "query=%22%20OR%201%3D1%20--")).total).toBe(0);
  });
  it("does not call an experienced role fresher eligible", async () => {
    const { adapter } = setup();
    await writeCatalogueSnapshot(
      adapter,
      source,
      [
        posting("one", {
          experience_requirement: "5+ years of experience",
          employment_type: "Full-time",
          title: "Engineer",
        }),
      ],
      now,
    );
    expect((await read(adapter, "experience=freshers")).total).toBe(0);
    expect((await read(adapter, "experience=internship")).total).toBe(0);
  });
  it("returns full source text only for a requested job", async () => {
    const { adapter } = setup();
    await writeCatalogueSnapshot(adapter, source, [posting("one")], now);
    const id = (await read(adapter)).rows[0].id;
    expect((await read(adapter, "action=job&id=" + id)).job.description).toBe(
      "Requirements\n- Python",
    );
  });
  it("rejects malformed or excessively large pagination", async () => {
    const { adapter } = setup();
    for (const offset of ["Infinity", "-1", "1.2", "99999999"])
      await expect(read(adapter, "offset=" + offset)).rejects.toThrow(
        "INVALID_QUERY",
      );
  });
  it("keeps stale sources out of the current job board", async () => {
    const { adapter, db } = setup();
    await writeCatalogueSnapshot(adapter, source, [posting("one")], now);
    db.prepare("UPDATE catalogue_sources SET last_success_at=?").run(
      "2026-01-01T00:00:00.000Z",
    );
    expect((await read(adapter)).total).toBe(0);
  });
  it("rejects incomplete duplicate-ID snapshots before any changes", async () => {
    const { adapter, db } = setup();
    await expect(
      writeCatalogueSnapshot(
        adapter,
        source,
        [posting("one"), posting("one")],
        now,
      ),
    ).rejects.toThrow("DUPLICATE_SOURCE_ID");
    expect(
      db.prepare("SELECT count(*) AS n FROM catalogue_jobs").get()?.n,
    ).toBe(0);
  });
});

it("counts all company remote roles without depending on the visible page", async () => {
  const { adapter } = setup();
  await writeCatalogueSnapshot(
    adapter,
    source,
    [posting("one", { work_mode: "Remote" }), posting("two")],
    now,
  );
  const page = await read(adapter, "companyId=company&limit=1");
  expect(page.total).toBe(2);
  expect(page.remoteTotal).toBe(1);
  expect(page.rows).toHaveLength(1);
});

it("summarizes only current openings for followed companies and rejects oversized lists", async () => {
  const { adapter, db } = setup();
  await writeCatalogueSnapshot(
    adapter,
    source,
    [posting("one"), posting("two")],
    now,
  );
  expect(
    (
      await read(
        adapter,
        "action=company_activity&ids=" +
          encodeURIComponent(JSON.stringify(["company", "missing"])),
      )
    ).rows,
  ).toEqual([{ id: "company", count: 2 }]);
  db.prepare("UPDATE catalogue_sources SET enabled=0").run();
  expect(
    (
      await read(
        adapter,
        "action=company_activity&ids=" + encodeURIComponent('["company"]'),
      )
    ).rows,
  ).toEqual([]);
  await expect(
    read(
      adapter,
      "action=company_activity&ids=" +
        encodeURIComponent(
          JSON.stringify(Array.from({ length: 13 }, (_, i) => "c" + i)),
        ),
    ),
  ).rejects.toThrow("INVALID_QUERY");
});
