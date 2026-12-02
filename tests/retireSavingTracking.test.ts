import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, expect, it } from "vitest";
const db = new PGlite();
beforeAll(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;
 create table candidate_applications(id int primary key,notes text);create table candidate_saved_companies(id int primary key);
 insert into candidate_applications values(1,'private historical record');insert into candidate_saved_companies values(1);
 alter table candidate_applications enable row level security;alter table candidate_saved_companies enable row level security;
 create policy old_application_access on candidate_applications for all to authenticated using(true) with check(true);
 create policy old_company_access on candidate_saved_companies for all to authenticated using(true) with check(true);
 grant all on candidate_applications,candidate_saved_companies to anon,authenticated,service_role;`);
  await db.exec(
    readFileSync(
      "supabase/migrations/202612020001_retire_saved_tracker.sql",
      "utf8",
    ),
  );
}, 30000);
afterAll(() => db.close());
it.each(["anon", "authenticated"])(
  "blocks all browser operations for %s without deleting stored rows",
  async (role) => {
    for (const table of ["candidate_applications", "candidate_saved_companies"])
      for (const command of [
        `select * from ${table}`,
        `insert into ${table}(id)values(2)`,
        `update ${table} set id=3 where id=1`,
        `delete from ${table}`,
      ]) {
        await expect(
          db.transaction(async (tx) => {
            await tx.exec("set local role " + role);
            await tx.exec(command);
          }),
        ).rejects.toThrow("permission denied");
      }
  },
);
it("retains private records and service-role account-deletion capability", async () => {
  expect(
    (await db.query("select * from candidate_applications")).rows,
  ).toHaveLength(1);
  expect(
    (await db.query("select * from candidate_saved_companies")).rows,
  ).toHaveLength(1);
  await db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    expect(
      (await tx.query("select * from candidate_applications")).rows,
    ).toHaveLength(1);
    await tx.exec(
      "delete from candidate_applications;delete from candidate_saved_companies;",
    );
  });
  expect(
    (await db.query("select * from candidate_applications")).rows,
  ).toHaveLength(0);
});
