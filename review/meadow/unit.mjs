import { safeLink, nameCandidate, sensitive } from "./validation.js";
import { components } from "./parts.js";
import assert from "node:assert/strict";
for (const v of [
  "Noor",
  "A",
  "José Lee",
  "李明",
  "ಪ್ರೀತಮ್",
  "محمد",
  "किरण",
  "Aditi Venkata Ramana Rao",
  "Anne-Marie",
  "O’Connor",
  "O'Connor",
  "e\u0301",
  "さくら",
])
  assert(nameCandidate(v), v);
for (const v of [
  "javascript:alert(1)",
  "https://example.com/?token=x",
  "https://127.0.0.1",
  "https://x@evil.com",
  "data:text/html,hello",
  "http://evil.com",
])
  assert(!safeLink(v));
for (const v of [
  "Passport 234",
  "religion",
  "Medical details",
  "bank details",
  "<img onerror=alert()>",
  "Caste",
])
  assert(sensitive.test(v));
assert(safeLink("https://github.com/controlled-example"));
assert.equal(components("Experience", "Role | Co | 2019 - 2021")[1][1], "Co");
assert(!components("Experience", "2019 | Some role | organization"));
console.log(
  "13 names, 7 URLs, 6 privacy patterns and 2 grouping checks passed",
);
import { historyFor, validEntry } from "./document.js";
const ingested = historyFor(
  {
    Experience: ["Researcher | Lab | 2022 - 2024"],
    Languages: ["Hindi: Fluent"],
    Skills: ["SQL"],
  },
  {},
  "extracted",
  1,
);
assert.equal(ingested.Experience[0].fields.employer, "Lab");
assert.equal(ingested.Languages[0].fields.level, "Fluent");
const edited = historyFor(
  { Skills: ["SQL", "Research"] },
  ingested,
  "manual",
  1,
);
assert.equal(edited.Skills[0].source, "extracted");
assert.equal(edited.Skills[1].source, "manual");
assert(!validEntry("Links", "javascript:alert(1)"));
assert(!validEntry("Email", "bad@"));
assert(!validEntry("Target roles", "a".repeat(101)));
console.log("Typed entries, provenance and value limits passed");
