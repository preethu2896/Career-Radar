import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync } from "node:fs";
import { catalogueRead } from "../supabase/functions/_shared/publicCatalogue.ts";
import { AssistantCatalogue } from "../src/mcp/catalogue.ts";

// Synthetic records only. Never accepts a database URL, token, backup or env file.
const preparedCounts = process.argv.includes("--prepared-counts");
const [reportPath, fixturePath] = process.argv
  .slice(2)
  .filter((arg) => arg !== "--prepared-counts");
const db = new DatabaseSync(":memory:");
const clock = new Date("2026-12-02T06:00:00.000Z");
const cases: any[] = [];
let active: any;
try {
  db.exec(readFileSync("catalogue/schema.sql", "utf8"));
  const company = db.prepare(
    "INSERT INTO catalogue_companies(id,name,name_key,profile_path,country,city,industry,record_json,added_at) VALUES(?,?,?,?,?,?,?,?,?)",
  );
  const source = db.prepare(
    "INSERT INTO catalogue_sources(id,provider,board_slug,company_id,official_url,last_success_at,next_due_at,snapshot_count) VALUES(?,?,?,?,?,?,?,?)",
  );
  const job = db.prepare(
    `INSERT INTO catalogue_jobs(id,company_id,source_id,source_job_id,company_slug,role_slug,title,location,work_mode,employment_type,description,skills,source_url,application_url,status,published_at,first_seen_at,content_hash,accepts_freshers,internship,search_text,location_key) VALUES(${Array(22).fill("?").join(",")})`,
  );
  const titles = [
    "Python Engineer",
    "C++ Engineer",
    "C# Engineer",
    "AI Researcher",
    "Sales Lead",
  ];
  db.exec("BEGIN");
  for (let c = 0; c < 100; c++) {
    const id = "company-" + String(c).padStart(3, "0");
    const name = "Company " + String(c).padStart(3, "0");
    const record = {
      id,
      name,
      city: "Bengaluru",
      country: "India",
      industry: "Software",
      addedAt: clock.toISOString(),
    };
    company.run(
      id,
      name,
      name.toLowerCase(),
      "/india/karnataka/bengaluru/" + id,
      "India",
      "Bengaluru",
      "Software",
      JSON.stringify(record),
      clock.toISOString(),
    );
    source.run(
      id,
      "LEVER",
      id,
      id,
      "https://example.invalid/" + id,
      clock.toISOString(),
      clock.toISOString(),
      200,
    );
    for (let j = 0; j < 200; j++) {
      const key = id + "-" + String(j).padStart(3, "0");
      const title = titles[j % titles.length]!;
      const location =
        j % 3 === 0
          ? "Bengaluru, India"
          : j % 3 === 1
            ? "London, United Kingdom"
            : "Remote";
      job.run(
        key,
        id,
        id,
        String(j),
        id,
        "role-" + j,
        title,
        location,
        j % 3 === 2 ? "Remote" : "Onsite",
        j % 7 === 0 ? "Internship" : "Full-time",
        "Requirements: company-stated details.",
        "[]",
        "https://example.invalid/job/" + key,
        "https://example.invalid/apply/" + key,
        "OPEN",
        new Date(clock.getTime() - (j % 35) * 86400000).toISOString(),
        clock.toISOString(),
        key,
        j % 11 === 0 ? 1 : 0,
        j % 7 === 0 ? 1 : 0,
        (title + " " + name + " " + location).toLowerCase(),
        location.toLowerCase(),
      );
    }
  }
  db.exec("COMMIT; ANALYZE;");
  db.prepare(
    "INSERT INTO catalogue_meta(key,value) VALUES('fixture_kind','query-plan-check')",
  ).run();
  if (preparedCounts)
    db.exec(
      readFileSync("catalogue/migrations/20261202_filter_counts.sql", "utf8"),
    );
  if (fixturePath) db.prepare("VACUUM INTO ?").run(fixturePath);
  const adapter = {
    dailyCounts: true,
    filterCounts: preparedCounts,
    execute: async (s: any) => {
      const plan = db
        .prepare("EXPLAIN QUERY PLAN " + s.sql)
        .all(...(s.args ?? []))
        .map((r: any) => String(r.detail));
      const start = performance.now();
      const rows = db.prepare(s.sql).all(...(s.args ?? []));
      active.statements.push({
        sql: s.sql,
        args: s.args ?? [],
        plan,
        ms: Math.round((performance.now() - start) * 100) / 100,
      });
      return { rows };
    },
  };
  const queries = [
    "action=jobs",
    "action=jobs&offset=24",
    "action=jobs&sort=posted",
    "action=jobs&sort=company",
    "action=jobs&query=python",
    "action=jobs&query=c%2B%2B",
    "action=jobs&query=c%23",
    "action=jobs&query=a",
    "action=jobs&query=%25",
    "action=jobs&location=Bangalore",
    "action=jobs&workMode=Remote",
    "action=jobs&experience=freshers&workMode=Onsite",
    "action=jobs&experience=internship",
    "action=jobs&company=Company%20050",
    "action=jobs&company=Company%20050&query=python",
    "action=jobs&companyId=company-050",
    "action=jobs&companyId=company-050&sort=company",
    "action=companies",
    "action=companies&sort=name",
    "action=companies&query=050",
    "action=companies&city=Bangalore",
    "action=companies&industry=Software",
    "action=facets",
    "action=company_facets",
    "action=counts",
    "action=job&id=company-050-001",
    "action=job&company=company-050&role=role-1",
    "action=company&id=company-050",
  ];
  for (const query of queries) {
    active = { query, statements: [] };
    try {
      const result: any = await catalogueRead(
        { ...adapter },
        new URL("https://fixture.invalid/?" + query),
        clock,
      );
      active.total = result.total ?? null;
      active.resultIds = (result.rows ?? []).map((r: any) => r.id);
    } catch (e) {
      active.error = String(e);
    }
    cases.push(active);
  }
  const assistant = new AssistantCatalogue(adapter, false, () =>
    clock.getTime(),
  );
  for (const input of [
    { query: "python", location: "India" },
    { query: "engineer", companyId: "company-050" },
    { query: "engineer", workplace: "Remote" as const },
  ]) {
    active = { query: "assistant:" + JSON.stringify(input), statements: [] };
    try {
      await assistant.search(input);
    } catch (e) {
      active.error = String(e);
    }
    cases.push(active);
  }
  const report = {
    syntheticCompanies: 100,
    syntheticJobs: 20000,
    clock: clock.toISOString(),
    cases,
    note: "Synthetic local query plans and timings only. Not Turso reads, actual user data, a provider measurement or production load test.",
  };
  if (reportPath) writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        syntheticJobs: 20000,
        cases: cases.map((c) => ({
          query: c.query,
          total: c.total,
          error: c.error,
          ms:
            Math.round(
              c.statements.reduce((sum: number, s: any) => sum + s.ms, 0) * 100,
            ) / 100,
          jobScans: c.statements
            .flatMap((s: any) => s.plan)
            .filter((p: string) => /\bSCAN (?:j|catalogue_jobs)\b/.test(p)),
          sourceWideJobRanges: c.statements
            .flatMap((s: any) => s.plan)
            .filter((p: string) =>
              /SEARCH j USING (?:COVERING )?INDEX \S+ \(source_id=\? AND status=\?\)$/.test(
                p,
              ),
            ),
          companyScans: c.statements
            .flatMap((s: any) => s.plan)
            .filter((p: string) => /\bSCAN c\b/.test(p)),
        })),
        note: report.note,
      },
      null,
      2,
    ),
  );
} finally {
  db.close();
}
