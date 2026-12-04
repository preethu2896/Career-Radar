import { expect, it } from "vitest";
import {
  DAY1,
  Day1Budget,
  guardedWriter,
} from "../supabase/functions/_shared/catalogueRunBudget.js";
it("contains exactly the approved three IDs and rejects Day 2", () => {
  const b = new Day1Budget();
  expect(DAY1.map((s) => s.name)).toEqual(["Meesho", "InMobi", "Sarvam AI"]);
  expect(() => b.assertSource("source-eeb7ebd47c35265b8fe46d9e")).toThrow(
    "UNAPPROVED",
  );
});
it("stops BEFORE an operation that could reach a source ceiling", async () => {
  const b = new Day1Budget();
  b.phase = DAY1[0].id;
  b.used[b.phase]!.reads = 3992;
  let calls = 0;
  const db = guardedWriter(
    {
      rowsRead: 0,
      rowsWritten: 0,
      execute: async () => {
        calls++;
        return { rows: [] };
      },
    },
    b,
  );
  await expect(
    db.execute({ sql: "SELECT id FROM public_incremental_state WHERE id=1" }),
  ).rejects.toThrow("HARD_STOP");
  expect(calls).toBe(0);
});
it("rejects unknown SQL before network execution", async () => {
  const b = new Day1Budget();
  let calls = 0;
  const db = guardedWriter(
    {
      rowsRead: 0,
      rowsWritten: 0,
      execute: async () => {
        calls++;
      },
    },
    b,
  );
  await expect(db.execute("SELECT * FROM catalogue_jobs")).rejects.toThrow(
    "HISTORICAL_SCAN",
  );
  expect(calls).toBe(0);
});
it("halts on an unexpected statement cost and never runs the next statement", async () => {
  const b = new Day1Budget();
  b.phase = DAY1[0].id;
  const raw = {
    rowsRead: 0,
    rowsWritten: 0,
    execute: async () => {
      raw.rowsRead += 50;
      return { rows: [] };
    },
  };
  const db = guardedWriter(raw, b);
  await expect(
    db.execute("SELECT id FROM public_incremental_state WHERE id=1"),
  ).rejects.toThrow("ENVELOPE");
  await expect(
    db.execute("SELECT id FROM public_incremental_state WHERE id=1"),
  ).rejects.toThrow("KILLED");
  expect(raw.rowsRead).toBe(50);
});
it("allocates shared costs cumulatively and preserves exact totals", () => {
  const b = new Day1Budget();
  b.phase = "shared";
  b.weights = [61, 64, 47];
  for (let i = 0; i < 900; i++) b.charge(1, 1);
  expect(b.total()).toEqual({ reads: 900, writes: 900 });
  DAY1.forEach((s, i) =>
    expect(
      Math.abs(b.used[s.id]!.reads - (900 * b.weights[i]!) / 172),
    ).toBeLessThanOrEqual(1),
  );
});
it("preserves emergency budget for kill/rollback and rejects unknown usage", () => {
  const b = new Day1Budget();
  b.used.prep!.writes = 455;
  expect(() => b.reserve(1, 5)).toThrow("HARD_STOP");
  const x = new Day1Budget();
  expect(() => x.charge(NaN, 0)).toThrow("UNKNOWN");
});

it("stops on missing provider counters and does not mirror a failed statement", async () => {
  const b = new Day1Budget();
  let mirrored = 0;
  const raw = {
    rowsRead: 0,
    rowsWritten: 0,
    measurementKnown: false,
    execute: async () => {
      throw Error("NETWORK");
    },
  };
  const db = guardedWriter(raw, b, () => {
    mirrored++;
  });
  await expect(
    db.execute("SELECT id FROM public_incremental_state WHERE id=1"),
  ).rejects.toThrow("UNKNOWN_USAGE");
  expect(b.stopped).toBe(true);
  expect(mirrored).toBe(0);
});
