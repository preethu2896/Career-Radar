import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite(),
  run = (s) => db.exec(s),
  deny = (s) => assert.rejects(run(s));
const a = "00000000-0000-0000-0000-000000000001",
  b = a.slice(0, -1) + "2";
await run(
  "create role anon;create role authenticated;create table candidate_accounts(id uuid primary key);insert into candidate_accounts values('" +
    a +
    "'),('" +
    b +
    "');create function current_candidate_id() returns uuid language sql as $$select current_setting('test.uid',true)::uuid$$",
);
await run(readFileSync("proposal.sql", "utf8"));
const write = "select confirm_professional(0,'{}')",
  count = async (n) =>
    assert.equal(
      (await db.query("select * from candidate_professional_details")).rows
        .length,
      n,
    );
await run("set role anon");
await deny(write);
await deny("select * from candidate_professional_details");
await run("set role authenticated");
await deny(write);
await run("set test.uid='" + a + "'");
await run(write);
await deny(write);
for (let d of [
  { Summary: ["x".repeat(1201)] },
  { Links: ["javascript:void"] },
  { Education: [{}] },
  { Experience: Array(51).fill("x") },
  { Other: [] },
])
  await deny("select confirm_professional(1,'" + JSON.stringify(d) + "')");
const record = (fields) => ({ revision: 1, source: "extracted", fields });
for (let bad of [
  { Summary: [record({ text: "a".repeat(1201) })] },
  { Links: [record({ text: "javascript:bad" })] },
  { Experience: [record({ salary: "x" })] },
  { Education: [record({ institution: 12 })] },
  { Education: Array(51).fill(record({ text: "short" })) },
  { Education: ["Design"] },
  { Education: [{ ...record({ text: "Design" }), source: "unknown" }] },
  { Name: [record({ text: "x" })] },
  { Phone: [record({ text: "x" })] },
])
  await deny("select confirm_professional(1,'" + JSON.stringify(bad) + "')");
await run(
  "select confirm_professional(1,'" +
    JSON.stringify({
      Education: [record({ qualification: "Design", institution: "College" })],
      Experience: [record({ role: "Designer", employer: "Studio" })],
    }) +
    "')",
);
await deny("select confirm_professional(1,'{}')");
await count(1);
await run("set test.uid='" + b + "'");
await count(0);
await deny("update candidate_professional_details set sections='{}'");
await deny("select confirm_professional(2,'{}')");
await run(write);
await count(1);
await run("reset role;delete from candidate_accounts where id='" + a + "'");
await count(1);
await run(readFileSync("rollback.sql", "utf8"));
await db.close();
console.log(
  "PASS RLS, grants, resolver, CAS, shape, limits, links, cascade and rollback",
);
