import { expect, it } from "vitest";
import { displayName } from "../src/services/displayName.js";
import { blockedCatalogueMessage } from "../src/services/catalogueAvailability.js";
it("formats greetings without overwriting mixed-case or international names", () => {
  expect(displayName(" kain  sterling ")).toBe("Kain Sterling");
  expect(displayName("McDonald")).toBe("McDonald");
  expect(displayName("李明")).toBe("李明");
  expect(displayName("éloïse")).toBe("Éloïse");
});
it("shows a date for the next calendar quota reset without promising that jobs are already live", () => {
  expect(blockedCatalogueMessage(new Date("2026-11-27T12:00:00Z"))).toContain(
    "1 December 2026",
  );
  expect(blockedCatalogueMessage(new Date("2026-12-31T12:00:00Z"))).toContain(
    "1 January 2027",
  );
  expect(blockedCatalogueMessage()).toContain("after restoration checks");
});
