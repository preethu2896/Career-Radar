// Run against a local production preview. No authentication or catalogue calls.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.route("**/api/**", (route) => route.abort());
  await page.addInitScript(() => {
    window.paints = [0, 0];
    const paint = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas.closest("#cast,.signals-perch")) {
        window.paints[Number(!!this.canvas.closest(".signals-perch"))]++;
        if (args.length === 9)
          this.canvas.eye = this.getTransform().e / this.canvas.width;
      }
      return paint.apply(this, args);
    };
  });
  await page.goto("http://localhost:5220/");
  await page.waitForSelector(
    '#cast button:last-child[data-phase="idle"] canvas',
  );
  const active = async () => {
    await page.evaluate(() => window.paints.fill(0));
    await page.waitForTimeout(500);
    return page.evaluate(() => window.paints);
  };
  const cast = page.locator("#cast canvas");
  assert.equal(await cast.count(), 3);
  assert.equal(await page.locator(".signals-perch canvas").count(), 3);
  assert.equal((await active())[1], 0);
  for (const actor of await cast.all()) {
    const box = await actor.boundingBox();
    const look = async (x) => {
      await page.mouse.move(x, box.y + box.height / 2);
      await page.waitForTimeout(450);
      return actor.evaluate((e) => e.eye);
    };
    assert.ok((await look(box.x)) < (await look(box.x + box.width)));
  }
  await page.evaluate(() =>
    document
      .querySelector(".signals-perch")
      .scrollIntoView({ block: "center", behavior: "instant" }),
  );
  await page.waitForTimeout(500);
  assert.equal((await active())[0], 0);
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll("#cast canvas")].every((c, i) => {
        const target = document
          .querySelectorAll(".source-art")
          [i].getBoundingClientRect();
        const r = c.getBoundingClientRect();
        return (
          Math.abs(r.top + r.height / 2 - target.top - target.height / 2) < 1
        );
      }),
    ),
  );
  await page.evaluate(() => document.querySelector("#motion-setting").click());
  await page.waitForTimeout(150);
  assert.deepEqual(await active(), [0, 0]);
  await page.evaluate(() => document.querySelector("#motion-setting").click());
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(200);
  assert.deepEqual(await active(), [0, 0]);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => document.querySelector("#trust a").click());
  await page.waitForURL("**/companies");
  await page.waitForTimeout(400);
  assert.equal(await cast.count(), 0);
  assert.deepEqual(await active(), [0, 0]);
} finally {
  await browser.close();
}
