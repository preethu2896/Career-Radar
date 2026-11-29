import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, it, expect } from "vitest";
const db = new PGlite();
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222";
beforeAll(async () => {
  await db.exec(
    `create table profiles(id uuid primary key,onboarding_complete boolean default false,first_name text); create table candidate_resumes(user_id uuid primary key); insert into profiles values('${a}',true,'Existing');`,
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/202611290001_onboarding_resume.sql",
      "utf8",
    ),
  );
}, 30000);
afterAll(() => db.close());
it("allows incomplete signup but rejects direct completion without an uploaded resume", async () => {
  await db.query("insert into profiles(id)values($1)", [b]);
  await expect(
    db.query("update profiles set onboarding_complete=true where id=$1", [b]),
  ).rejects.toThrow("Upload and save");
  expect(
    (
      await db.query<any>(
        "select onboarding_complete from profiles where id=$1",
        [b],
      )
    ).rows[0].onboarding_complete,
  ).toBe(false);
});
it("rejects a first completed insert even when another user has a resume", async () => {
  await db.query("insert into candidate_resumes values($1)", [a]);
  await expect(
    db.query(
      "insert into profiles(id,onboarding_complete)values('33333333-3333-4333-8333-333333333333',true)",
    ),
  ).rejects.toThrow("Upload and save");
});
it("allows completion only after the owner's confirmed metadata exists", async () => {
  await db.query("insert into candidate_resumes values($1)", [b]);
  await db.query(
    "insert into profiles(id,onboarding_complete)values($1,true) on conflict(id)do update set onboarding_complete=excluded.onboarding_complete",
    [b],
  );
  expect(
    (
      await db.query<any>(
        "select onboarding_complete from profiles where id=$1",
        [b],
      )
    ).rows[0].onboarding_complete,
  ).toBe(true);
});
it("preserves completed accounts and permits subsequent profile upserts after PDF removal", async () => {
  await db.query("delete from candidate_resumes where user_id=$1", [a]);
  await db.query(
    "insert into profiles(id,onboarding_complete,first_name)values($1,true,'Updated') on conflict(id)do update set onboarding_complete=excluded.onboarding_complete, first_name=excluded.first_name",
    [a],
  );
  expect(
    (await db.query<any>("select first_name from profiles where id=$1", [a]))
      .rows[0].first_name,
  ).toBe("Updated");
});
it("does not allow completion after removing a resume from an incomplete account", async () => {
  await db.query("update profiles set onboarding_complete=false where id=$1", [
    b,
  ]);
  await db.query("delete from candidate_resumes where user_id=$1", [b]);
  await expect(
    db.query(
      "insert into profiles(id,onboarding_complete)values($1,true) on conflict(id)do update set onboarding_complete=true",
      [b],
    ),
  ).rejects.toThrow("Upload and save");
});
