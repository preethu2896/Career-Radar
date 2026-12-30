import { journeyProgress } from "../src/ui/mascotJourney.js";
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
