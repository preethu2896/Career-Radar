import { describe, it, expect } from "vitest";
import { displayName } from "../src/ui/authentication/greeting.js";
describe("Local decorative first-name display", () => {
  it.each([
    "Preetham",
    "Sanjana",
    "Rahul",
    "Priya",
    "Alex",
    "John",
    "Maria",
    "Aarav",
    "Mohammed",
    "José",
    "Zoë",
    "Anne-Marie",
    "O'Connor",
    "李明",
    "محمد",
    "ಪ್ರೀತಮ್",
    "さくら",
    "李",
    "A",
    "Mary Jane",
    "किरण",
    "علي حسن",
    "D’Arcy",
    "e\u0301",
    "阿·明",
    "Jean  Paul",
    "A‑B",
  ])("preserves %s", (value) =>
    expect(displayName("  " + value + "  ")).toBe(value),
  );
  it.each([
    "",
    "  ",
    "<script>bad()</script>",
    "<img src=x onerror=alert(1)>",
    "a@b.test",
    "\u202eName",
    "https://invalid.test/",
  ])("uses a neutral fallback for %s", (value) =>
    expect(displayName(value)).toBe(""),
  );
  it("limits long names without splitting graphemes", () =>
    expect(displayName("e\u0301".repeat(65))).toBe("e\u0301".repeat(28) + "…"));
  it("accepts 512 generated combinations, independent of a dictionary", () => {
    const alphabet = Array.from("AzñéعकЖ李あಕΔ");
    let seed = 923;
    const next = () => (seed = (seed * 16807) % 2147483647);
    for (let n = 0; n < 512; n++) {
      const name = Array.from(
        { length: (next() % 25) + 1 },
        () => alphabet[next() % alphabet.length],
      ).join("");
      expect(displayName(name)).toBe(name);
    }
  });
});
