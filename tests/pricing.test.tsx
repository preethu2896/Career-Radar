import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PricingSection } from "../src/ui/PricingSection.js";
import { prices, formatPrice, passes } from "../src/ui/pricing.js";

it("uses approved integer amounts for all regional passes", () => {
  expect(passes).toEqual([7, 30, 90]);
  expect(prices).toEqual({
    USD: { 0: 0, 7: 399, 30: 999, 90: 1999 },
    INR: { 0: 0, 7: 9900, 30: 29900, 90: 59900 },
  });
  expect(
    [0, ...passes].map((d) => formatPrice("USD", d as keyof typeof prices.USD)),
  ).toEqual(["$0", "$3.99", "$9.99", "$19.99"]);
  expect(
    [0, ...passes].map((d) => formatPrice("INR", d as keyof typeof prices.INR)),
  ).toEqual(["₹0", "₹99", "₹299", "₹599"]);
});
for (const standalone of [false, true])
  it(
    "offers only free navigation and no purchase flow, standalone=" +
      standalone,
    () => {
      const html = renderToStaticMarkup(
        <PricingSection standalone={standalone} />,
      );
      expect(html.match(/<article/g)).toHaveLength(2);
      expect(html.match(/<a /g)).toHaveLength(1);
      expect(html).toContain('aria-label="Pricing region"');
      expect(html).not.toMatch(/>Pricing region<|Regional prices are for comparison/);
      expect(html).toContain('href="/jobs"');
      expect(html).toContain("One-time payment. No auto-renewal.");
      expect(html).toMatch(
        /<button[^>]*disabled[^>]*>Pro access — coming soon/,
      );
      expect(html).not.toMatch(/checkout|<form/i);
      expect(html.match(/type="radio"/g)).toHaveLength(3);
      expect(html).toContain("$9.99");
      expect(html.match(/aria-expanded=/g) ?? []).toHaveLength(
        standalone ? 5 : 0,
      );
    },
  );
