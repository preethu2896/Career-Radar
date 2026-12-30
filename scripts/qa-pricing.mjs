import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
try {
  for (const [width, height] of [
    [320, 568],
    [1440, 900],
    [390, 844],
    [390, 664],
    [375, 812],
    [430, 932],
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
    await page.route("**/api/**", (route) => route.abort());
    for (const path of ["/", "/pricing"]) {
      await page.goto("http://localhost:5240" + path);
      const section = page.locator("#pricing");
      await section.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const radios = section.getByRole("radio");
      const region = section.getByRole("combobox", { name: "Pricing region" });
      const pro = section.locator(".pass-pro");
      const paid = pro.getByRole("button");
      assert.equal(await section.locator("article").count(), 2);
      assert.equal(await region.inputValue(), "USD");
      assert.ok(await radios.nth(1).isChecked());
      assert.equal(await pro.locator("strong").innerText(), "$9.99");
      assert.ok(await paid.isDisabled());
      assert.equal(
        await section.getByRole("link").getAttribute("href"),
        "/jobs",
      );
      assert.equal(
        await section
          .locator(".pass-pair")
          .evaluate(
            (e) => getComputedStyle(e).gridTemplateColumns.split(" ").length,
          ),
        mobile ? 1 : 2,
      );
      assert.ok(
        await section.evaluate((e) =>
          [...e.querySelectorAll("select,input,a,button")].every(
            (x) => x.offsetHeight >= 44,
          ),
        ),
      );
      if (path === "/") {
        for (const [s, n] of [
          ["#trust + #signals + #pricing", 1],
          ["#cast canvas", 3],
          [".signals-perch canvas", 3],
          [".company-strip ul:first-child li", 24],
          ["#signals button", 6],
        ])
          assert.equal(await page.locator(s).count(), n);
      }
      const initial = await pro.evaluate((e) => e.offsetHeight);
      const forbidden = (r) => {
        if (["fetch", "xhr", "document"].includes(r.resourceType()))
          errors.push(r.url());
      };
      page.on("request", forbidden);
      await paid.evaluate((e) => e.click());
      for (const i of [0, 2, 1]) {
        const radio = radios.nth(i);
        if (mobile) await radio.tap();
        else await radio.click();
        for (const currency of ["INR", "USD"]) {
          await region.selectOption(currency);
          assert.ok(await radio.isChecked());
          const india = currency === "INR";
          assert.equal(
            await section.locator("strong").first().innerText(),
            india ? "₹0" : "$0",
          );
          assert.equal(
            await pro.locator("strong").innerText(),
            (india ? ["₹99", "₹299", "₹599"] : ["$3.99", "$9.99", "$19.99"])[i],
          );
          assert.match(
            await pro.getByRole("status").innerText(),
            new RegExp([7, 30, 90][i] + " days"),
          );
          assert.equal(await pro.evaluate((e) => e.offsetHeight), initial);
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
          );
        }
      }
      await radios.nth(1).press("ArrowRight");
      assert.ok(await radios.last().isChecked());
      assert.ok(
        await radios
          .last()
          .evaluate(
            (el) =>
              getComputedStyle(el.nextElementSibling).outlineStyle === "solid",
          ),
      );
      if (path === "/pricing") {
        const faq = page.locator(".pass-questions button");
        assert.equal(await faq.count(), 5);
        for (let i = 1; i < 5; i++) {
          await faq.nth(i).press("Enter");
          assert.equal(await faq.nth(i).getAttribute("aria-expanded"), "true");
          assert.equal(
            await faq.nth(i - 1).getAttribute("aria-expanded"),
            "false",
          );
        }
        await faq.last().press("Space");
        assert.equal(await faq.last().getAttribute("aria-expanded"), "false");
        await page.emulateMedia({ reducedMotion: "reduce" });
        assert.equal(
          await page
            .locator(".career-faq-answer")
            .first()
            .evaluate((e) => getComputedStyle(e).transitionDuration),
          "0s",
        );
      }
      page.off("request", forbidden);
      assert.deepEqual(errors, []);
      console.log(width, height, path, "PASS");
    }
    await page.close();
  }
} finally {
  await browser.close();
}
