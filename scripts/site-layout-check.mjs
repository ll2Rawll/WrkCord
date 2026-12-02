/** Browser regression check: displayed screenshots must retain their intrinsic proportions. */
import { chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
const local = process.argv.includes("--local"),
  diagnose = process.argv.includes("--diagnose");
const origin = process.env.SITE_URL || "https://ll2rawll.github.io/WrkCord/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  reducedMotion: "reduce",
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await fs.mkdir("media/work/site-fix", { recursive: true });
if (local) {
  await page.route("**/WrkCord/?layout-check=*", async (route) =>
    route.fulfill({
      contentType: "text/html",
      body: await fs.readFile("website/dist/index.html", "utf8"),
    }),
  );
  for (const [name, type] of [
    ["styles.css", "text/css"],
    ["app.js", "text/javascript"],
  ])
    await page.route(`**/WrkCord/${name}`, async (route) =>
      route.fulfill({
        contentType: type,
        body: await fs.readFile(`website/dist/${name}`, "utf8"),
      }),
    );
}
try {
  await page.goto(`${origin}?layout-check=${Date.now()}`, {
    waitUntil: "networkidle",
  });
  const measure = async () =>
    page.locator("#view-image").evaluate((img) => {
      const s = getComputedStyle(img),
        b = img.getBoundingClientRect();
      return {
        natural: img.naturalWidth / img.naturalHeight,
        displayed:
          (b.width -
            parseFloat(s.borderLeftWidth) -
            parseFloat(s.borderRightWidth)) /
          (b.height -
            parseFloat(s.borderTopWidth) -
            parseFloat(s.borderBottomWidth)),
        width: b.width,
        height: b.height,
      };
    });
  await page.locator("#workspace-panel").scrollIntoViewIfNeeded();
  await page.locator("#view-image").evaluate((img) => img.decode());
  if (diagnose) {
    console.log("Current mobile screenshot proportions:", await measure());
    await page
      .locator("#workspace-panel")
      .screenshot({ path: "media/work/site-fix/before.png" });
  } else
    for (const width of [360, 390, 430, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const name of ["Write", "Run", "Build together"]) {
        await page.getByRole("tab", { name, exact: false }).click();
        await page.locator("#view-image").evaluate((img) => img.decode());
        const dimensions = await measure();
        expect(
          Math.abs(dimensions.displayed - dimensions.natural),
        ).toBeLessThan(0.015);
        await expect(page.locator("#view-full-image")).toHaveAttribute(
          "href",
          await page.locator("#view-image").evaluate((img) => img.src),
        );
        const contained = await page.locator("#view-image").evaluate((img) => {
          const a = img.getBoundingClientRect(),
            p = img.closest(".workspace-showcase").getBoundingClientRect();
          return (
            a.left >= p.left &&
            a.right <= p.right &&
            a.top >= p.top &&
            a.bottom <= p.bottom
          );
        });
        expect(contained).toBe(true);
        if (width === 390)
          await page
            .locator("#workspace-panel")
            .screenshot({
              path: `media/work/site-fix/390-${name.replaceAll(" ", "-")}.png`,
            });
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      console.log(
        `${width}px: three tabs preserve image ratio, fit within the card, and link to the full image.`,
      );
    }
  expect(errors).toEqual([]);
} finally {
  await browser.close();
}
