import { journeyProgress, reunionProgress } from "../src/ui/mascotJourney.js";
import { CompanySignals } from "../src/ui/CompanySignals.js";
import { it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CareerWalkthrough } from "../src/ui/walkthrough/CareerWalkthrough.js";
it("exposes the real journey and direct jobs link without animation", () => {
  const html = renderToStaticMarkup(<CareerWalkthrough />);
  expect(html).not.toMatch(/<(img|picture|canvas)\b/);
  expect(html.match(/id="how-it-works"/g)).toHaveLength(1);
  expect(html).toMatch(
    /Discover\..*Review\..*Apply\..*Unlock application links.*href="\/jobs"/,
  );
  expect(html.match(/aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(3);
});
it("scrubs a single actor at a time across the same stops in both directions", () => {
  const at = (y: number) =>
    [0, 1, 2].map((i) => journeyProgress(y, 1000, [1500, 1900, 2300], i));
  const stops = [0, 500, 910, 1110, 1310, 1510, 1710];
  const poses = stops.map(at);
  expect(poses).toEqual([
    [0, 0, 0],
    [0.5, 0, 0],
    [1, 0, 0],
    [1, 0.5, 0],
    [1, 1, 0],
    [1, 1, 0.5],
    [1, 1, 1],
  ]);
  expect(stops.reverse().map(at)).toEqual(poses.reverse());
  expect([1000, 1100, 1000].map(at)[2]).toEqual(at(1000));
});

it("reserves three seats without duplicate artwork or employer links", () => {
  const html = renderToStaticMarkup(<CompanySignals />);
  expect(html).toContain('href="/companies"');
  expect(html.match(/href=/g)).toHaveLength(1);
  expect(html).toContain("Access restrictions apply");
  expect(html).toMatch(
    /signals-perch.*<span><\/span><span><\/span><span><\/span>/,
  );
  expect(html).not.toMatch(/<(img|canvas|video)\b/);
});
it("leaves Apply settled before converging, then retraces each path", () => {
  const at = (y: number) =>
    [0, 1, 2].map((i) => reunionProgress(y, 1500, 2400, i));
  expect(at(1499)).toEqual([0, 0, 0]);
  expect(at(2400)).toEqual([1, 1, 1]);
  const mid = at(1950);
  expect(mid[0]).toBeLessThan(mid[1]!);
  expect(mid[1]).toBeLessThan(mid[2]!);
  expect(at(2150)[0]).toBeGreaterThan(mid[0]!);
  expect(at(1950)).toEqual(mid);
});
