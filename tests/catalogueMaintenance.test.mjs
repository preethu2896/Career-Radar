import { expect, it, vi } from "vitest";
import { mkdtemp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import {
  MeteredTurso,
  FilterTotals,
  CatalogueArchive,
  restoreArchive,
  filterSchemaStatements,
  scanGuardStatements,
} from "../scripts/catalogue-maintenance.mjs";
import {
  shortJobSearchResult,
  appendJobSearchAliases,
  normaliseJobSearchAliases,
} from "../supabase/functions/_shared/catalogueSearch.ts";
import { legacyCatalogueRead as catalogueRead } from "./helpers/legacyCatalogue.ts";
const stmt = (read = 0, written = 0) => ({
  cols: [],
  rows: [],
  rows_read: read,
  rows_written: written,
  affected_row_count: 0,
});
const http = (result) => ({
  ok: true,
  json: async () => ({
    results: [{ type: "ok", response: { type: "execute", result } }],
  }),
});
it("uses exact provider metrics, stops at its budget and never retries failures", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(http(stmt(4, 2)))
    .mockResolvedValueOnce(http(stmt(7, 0)));
  const db = new MeteredTurso({
    url: "libsql://example.invalid",
    authToken: "synthetic",
    fetcher,
    maxReads: 10,
  });
  await db.execute("SELECT 1");
  expect(db.rowsRead).toBe(4);
  expect(db.rowsWritten).toBe(2);
  await expect(db.execute("SELECT 2")).rejects.toThrow("BUDGET_EXCEEDED");
  expect(db.rowsRead).toBe(11);
  expect(fetcher).toHaveBeenCalledTimes(2);
  await expect(db.execute("SELECT 3")).rejects.toThrow("BUDGET_EXHAUSTED");
  expect(fetcher).toHaveBeenCalledTimes(2);
  const offline = vi.fn().mockResolvedValue({ ok: false, status: 503 });
  await expect(
    new MeteredTurso({
      url: "libsql://example.invalid",
      authToken: "synthetic",
      fetcher: offline,
    }).execute("SELECT 1"),
  ).rejects.toThrow("NO_RETRY");
  expect(offline).toHaveBeenCalledTimes(1);
});
it("does not pretend rowsAffected or returned rows are rowsRead", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(http({ cols: [], rows: [], affected_row_count: 99 }));
  await expect(
    new MeteredTurso({
      url: "libsql://example.invalid",
      authToken: "synthetic",
      fetcher,
    }).execute("SELECT 1"),
  ).rejects.toThrow("SERVER_READ_METRICS_REQUIRED");
});
it("makes transactions stop on failed steps and keeps their measured costs", async () => {
  const fetcher = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      results: [
        {
          type: "ok",
          response: {
            type: "batch",
            result: {
              step_results: [stmt(), stmt(5, 1), null, stmt()],
              step_errors: [null, null, { code: "SQLITE_CONSTRAINT" }, null],
            },
          },
        },
      ],
    }),
  });
  const db = new MeteredTurso({
    url: "libsql://example.invalid",
    authToken: "synthetic",
    fetcher,
  });
  await expect(
    db.transaction([{ sql: "INSERT INTO example VALUES(?)", args: [1] }]),
  ).rejects.toThrow("SQLITE_CONSTRAINT");
  const steps = JSON.parse(fetcher.mock.calls[0][1].body).requests[0].batch
    .steps;
  expect(steps[2].condition).toEqual({ type: "ok", step: 1 });
  expect(steps[3].condition).toEqual({
    type: "not",
    cond: { type: "ok", step: 2 },
  });
  expect(db.rowsRead).toBe(5);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("rejects short/wildcard-only searches before any database work and preserves empty browsing", async () => {
  for (const query of ["a", "%", "_"]) {
    const execute = vi.fn(async () => {
      throw Error("unexpected database request");
    });
    const result = await catalogueRead(
      { execute },
      new URL(
        "https://example.invalid/?action=jobs&query=" +
          encodeURIComponent(query),
      ),
    );
    expect(result.searchNotice).toBeTruthy();
    expect(result.rows).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
  }
  expect(
    shortJobSearchResult(
      new URL("https://example.invalid/?action=jobs&query="),
    ),
  ).toBeNull();
  expect(normaliseJobSearchAliases("c++ c# .net")).toBe("cpp csharp dotnet");
  expect(appendJobSearchAliases("c++ c# .net engineer")).toBe(
    "c++ c# .net engineer cpp csharp dotnet",
  );
  expect(appendJobSearchAliases(appendJobSearchAliases("c++ engineer"))).toBe(
    "c++ engineer cpp",
  );
  expect(normaliseJobSearchAliases("vc++ engineer")).toBe("vc++ engineer");
});
it("builds totals from the same rows streamed into an archive and restores all main tables", async () => {
  const dir = await mkdtemp(join(tmpdir(), "careerradar-maintenance-test-"));
  const archive = new CatalogueArchive(join(dir, "snapshot.jsonl.gz"));
  const schema = {
    catalogue_companies:
      "CREATE TABLE catalogue_companies(id TEXT PRIMARY KEY,name TEXT)",
    catalogue_sources:
      "CREATE TABLE catalogue_sources(id TEXT PRIMARY KEY,company_id TEXT REFERENCES catalogue_companies(id))",
    catalogue_jobs:
      "CREATE TABLE catalogue_jobs(id TEXT PRIMARY KEY,source_id TEXT REFERENCES catalogue_sources(id),status TEXT,work_mode TEXT,internship INTEGER,published_at TEXT)",
    catalogue_meta:
      "CREATE TABLE catalogue_meta(key TEXT PRIMARY KEY,value TEXT)",
  };
  await archive.add({ kind: "header", schema });
  await archive.add({
    table: "catalogue_companies",
    rowid: 1,
    record: { id: "company", name: "Fixture\u2028Labs\u2029Unicode" },
  });
  await archive.add({
    table: "catalogue_sources",
    rowid: 1,
    record: { id: "source", company_id: "company" },
  });
  const totals = new FilterTotals();
  for (const [i, status] of ["OPEN", "CLOSED", "OPEN"].entries()) {
    const row = {
      id: "job-" + i,
      source_id: "source",
      status,
      work_mode: "Remote",
      internship: 0,
      published_at: "2026-12-02",
    };
    totals.add(row);
    await archive.add({ table: "catalogue_jobs", rowid: i + 1, record: row });
  }
  await archive.add({
    table: "catalogue_meta",
    rowid: 1,
    record: { key: "import_state", value: "ready" },
  });
  const result = await archive.close();
  expect(totals.open).toBe(2);
  expect([...totals.totals.values()][0][3]).toBe(2);
  expect(result.rows.catalogue_jobs).toBe(3);
  const restored = await restoreArchive(
    archive.path,
    join(dir, "restored.sqlite"),
    result.rows,
  );
  expect(restored.restored).toBe(true);
});
it("installs a schema without running backfills and detects concurrent job changes", async () => {
  const migration = await readFile(
    "catalogue/migrations/20261202_filter_counts.sql",
    "utf8",
  );
  const statements = filterSchemaStatements(migration);
  expect(statements).toHaveLength(7);
  expect(
    statements.some((s) => /^INSERT|^DELETE|^BEGIN|^COMMIT/.test(s.sql)),
  ).toBe(false);
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(await readFile("catalogue/schema.sql", "utf8"));
    db.exec(
      "INSERT INTO catalogue_companies(id,name,name_key,profile_path,record_json,added_at) VALUES('company','Fixture','fixture','/fixture','{}','2026-12-02'); INSERT INTO catalogue_sources(id,provider,board_slug,company_id,official_url,next_due_at) VALUES('source','LEVER','fixture','company','https://example.invalid','2026-12-02'); INSERT INTO catalogue_jobs(id,company_id,source_id,source_job_id,company_slug,role_slug,title,source_url,first_seen_at,content_hash,accepts_freshers,internship,search_text,location_key) VALUES('job','company','source','one','fixture','engineer','Engineer','https://example.invalid','2026-12-02','hash',0,0,'c++ engineer','india'); INSERT INTO catalogue_meta(key,value) VALUES('catalogue_setup_revision','0'),('catalogue_setup_owner','test-run');",
    );
    for (const s of scanGuardStatements()) db.exec(s.sql);
    db.exec(
      "INSERT INTO catalogue_meta(key,value) VALUES('catalogue_setup_alias_owner','test-run'); UPDATE catalogue_jobs SET search_text='c++ engineer cpp' WHERE id='job'; DELETE FROM catalogue_meta WHERE key='catalogue_setup_alias_owner'",
    );
    expect(
      db
        .prepare(
          "SELECT value FROM catalogue_meta WHERE key='catalogue_setup_revision'",
        )
        .get().value,
    ).toBe("0");
    db.exec(
      "UPDATE catalogue_jobs SET search_text='external change' WHERE id='job'",
    );
    expect(
      db
        .prepare(
          "SELECT value FROM catalogue_meta WHERE key='catalogue_setup_revision'",
        )
        .get().value,
    ).toBe("1");
  } finally {
    db.close();
  }
});
