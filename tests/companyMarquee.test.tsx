import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { existsSync } from "node:fs";
import {
  CompanyLogoMarquee,
  featuredCompanies,
} from "../src/ui/CompanyLogoMarquee.js";
it("keeps one accessible company list and no standalone controls", () => {
  const html = renderToStaticMarkup(<CompanyLogoMarquee />);
  expect(html.match(/<ul /g)).toHaveLength(2);
  expect(html).toContain('<ul aria-hidden="true">');
  expect(html).not.toMatch(/<(a |button|h2)/);

  expect(new Set(featuredCompanies).size).toBe(24);
  for (const name of featuredCompanies)
    expect(existsSync("public/marquee/" + name.toLowerCase() + ".svg")).toBe(
      true,
    );
});
