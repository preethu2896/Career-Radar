// Against a local production preview. No live catalogue access.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const expected = [
  "What is CareerRadar?",
  "Is CareerRadar free to use?",
  "Where do the job listings come from?",
  "Can I apply directly through CareerRadar?",
  "How is CareerRadar different from other job boards?",
  "Are all listed jobs still open?",
];
try {
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
    [320, 568],
    [390, 664],
    [430, 932],
    [375, 812],
    [1280, 800],
    [1920, 1080],
  ]) {
    const mobile = width < 500;
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: mobile,
      isMobile: mobile,
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    await page.route("**/api/**", (r) => r.abort());
    await page.goto("http://localhost:5240/");
    const faq = page.locator("#trust + #signals");
    await faq.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const buttons = faq.locator("button");
    assert.deepEqual(await buttons.allTextContents(), expected);
    const state = async (index) => {
      await page.waitForTimeout(270);
      const results = await buttons.evaluateAll(
        (els, open) =>
          els.every((el, i) => {
            const answer = document.getElementById(
              el.getAttribute("aria-controls"),
            );
            return (
              el.getAttribute("aria-expanded") === String(i === open) &&
              answer.getAttribute("aria-labelledby") === el.id &&
              answer.getAttribute("aria-hidden") === String(i !== open) &&
              el.offsetHeight >= 44 &&
              el.querySelector("svg").getBoundingClientRect().width === 20 &&
              (i === open
                ? answer.offsetHeight >= answer.querySelector("p").scrollHeight
                : answer.offsetHeight === 0)
            );
          }),
        index,
      );
      assert.ok(results, "state " + index + " at " + width);
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth,
        ),
        false,
      );
    };
    await state(0);
    await faq.evaluate((e) =>
      e.scrollIntoView({ behavior: "instant", block: "start" }),
    );
    await page.waitForTimeout(500);
    const box = await faq.boundingBox();
    const columns = await faq.evaluate(
      (e) => getComputedStyle(e).gridTemplateColumns.split(" ").length,
    );
    assert.equal(columns, mobile ? 1 : 2);
    await faq.screenshot({ path: "/tmp/faq-" + width + "-" + height + ".png" });
    for (let i = 1; i < 6; i++) {
      const row = buttons.nth(i);
      if (mobile) await row.tap();
      else await row.click();
      await state(i);
    }
    await buttons.last().press("Enter");
    await state(-1);
    await buttons.first().press("Space");
    await state(0);
    assert.ok(
      await buttons
        .first()
        .evaluate(
          (e) =>
            e.matches(":focus-visible") &&
            getComputedStyle(e).outlineStyle !== "none",
        ),
    );
    const panel = faq.locator('[role="region"]').first();
    const duration = () =>
      panel.evaluate((e) => getComputedStyle(e).transitionDuration);
    assert.equal(await duration(), "0.21s");
    await page.locator("#motion-setting").evaluate((el) => el.click());
    assert.equal(await duration(), "0s");
    await page.locator("#motion-setting").evaluate((el) => el.click());
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await duration(), "0s");
    await buttons.nth(1).press("Enter");
    await state(1);
    if (width === 390 && height === 844) {
      await page.goto("about:blank");
      await page.goto("http://localhost:5240/#signals");
      await faq.waitFor();
      await page.waitForFunction(() => Math.abs(document.querySelector("#signals").getBoundingClientRect().top - 84) < 5);
    }
    assert.deepEqual(errors, []);
    console.log(width, height, columns, box.height, "PASS");
    await page.close();
  }
} finally {
  await browser.close();
}
