import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CareerFaqSection } from "../src/ui/CareerFaqSection.js";

it("provides the six landing answers and their controls in the initial markup", () => {
  const html = renderToStaticMarkup(<CareerFaqSection />);
  expect(html.match(/id="signals"/g)).toHaveLength(1);
  expect(html.match(/<button/g)).toHaveLength(6);
  expect(html.match(/aria-expanded="true"/g)).toHaveLength(1);
  const buttons = html.match(/<button[^>]*>/g);
  const regions = html.match(/<div[^>]*role="region"[^>]*>/g);
  for (let i = 0; i < 6; i++) {
    expect(buttons?.[i]).toContain(`aria-controls="career-faq-answer-${i}"`);
    expect(buttons?.[i]).toContain(`aria-expanded="${i === 0}"`);
    expect(regions?.[i]).toContain(`aria-labelledby="career-faq-question-${i}"`);
    expect(regions?.[i]).toContain(`aria-hidden="${i !== 0}"`);
  }
  expect(html).toContain("subject to your available unlocks");
  expect(html).toContain("website or recruitment portal");
  expect(html).toContain("Job availability can change");
  expect(html).not.toMatch(/<img|<canvas|<video/);
});
