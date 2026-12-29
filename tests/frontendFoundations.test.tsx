import React from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, it, expect } from "vitest";
import { Button, DialogAction, Hint } from "../src/ui/foundations/Controls.js";
describe("Opt-in frontend controls", () => {
  it("does not submit by default and locks busy actions", () => {
    const html = renderToStaticMarkup(
      <Button busyLabel="Working">Save</Button>,
    );
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("disabled");
    expect(html).toContain("Working");
  });
  it("preserves native actions and accessible names", () => {
    expect(
      renderToStaticMarkup(
        <Button variant="icon" type="submit" aria-label="Go" />,
      ),
    ).toMatch(/aria-label="Go".*type="submit"/);
  });
  it("connects dialogs and hints to unique descriptions", () => {
    const html = renderToStaticMarkup(
      <>
        <DialogAction label="Show" title="Options" sheet>
          Fields
        </DialogAction>
        <Hint label="Help" description="Review" />
      </>,
    );
    expect(html).toContain("kit-sheet");
    expect(html).toContain('role="tooltip"');
    const ids = [
      ...html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g),
    ].map((x) => x[1]);
    expect(new Set(ids).size).toBe(2);
    for (const id of ids) expect(html).toContain('id="' + id + '"');
  });
  it("preserves the nine approved root colours", () => {
    const css = readFileSync("src/ui/app.css", "utf8");
    for (const [key, value] of Object.entries({
      ink: "202722",
      muted: "69716b",
      paper: "f4f1e8",
      surface: "faf9f4",
      deep: "15372f",
      "deep-2": "204c40",
      lime: "c8f269",
      line: "dedfd5",
      coral: "ef715f",
    }))
      expect(css).toContain("--" + key + ": #" + value + ";");
  });
});
