import {
  journeyProgress,
  backingHeight,
  gazeAt,
  motionWork,
} from "../src/ui/mascotJourney.js";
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

it("keeps the original actors at their destinations beyond Apply", () => {
  for (const y of [2000, 3000, 2100])
    expect(
      [0, 1, 2].map((i) => journeyProgress(y, 1000, [1500, 1900, 2300], i)),
    ).toEqual([1, 1, 1]);
});
it("reserves an independent decorative trio without its own downloads", () => {
  const html = renderToStaticMarkup(<CompanySignals />);
  expect(html.match(/<canvas/g)).toHaveLength(3);
  expect(html).toContain('signals-perch" aria-hidden="true"');
  expect(html).toContain('href="/companies"');
  expect(html.match(/href=/g)).toHaveLength(1);
  expect(html).toContain("Access restrictions apply");
  expect(html).not.toMatch(/<(img|video)\b/);
});
it("caps density at the selected texture size", () => {
  expect([1, 2, 3].map((dpr) => backingHeight(134.7, dpr, 532))).toEqual([
    135, 270, 405,
  ]);
  expect(backingHeight(200, 3, 532)).toBe(532);
});
it("limits Glide gaze in both directions", () => {
  expect(gazeAt(0, 0, 145, true)).toEqual({ x: 0, y: 0 });
  expect(gazeAt(-500, 500, 145, true)).toEqual({ x: -0.78, y: 0.85 });
  expect(gazeAt(500, -500, 145, true)).toEqual({ x: 0.78, y: -0.85 });
});
it("suspends each group separately and stops both on pause or hidden tabs", () => {
  expect(motionWork(true, false, false, false)).toEqual({
    hero: true,
    group: false,
  });
  expect(motionWork(false, true, false, false)).toEqual({
    hero: false,
    group: true,
  });
  for (const still of [true, false])
    expect(motionWork(true, true, still, !still)).toEqual({
      hero: false,
      group: false,
    });
});
