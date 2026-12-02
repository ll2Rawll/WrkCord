/** Verify chapter seeking, responsive video selection, captions, and complete playback. */
import { chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { chapters, duration } from "./media/feature-tour.mjs";
const local = process.argv.includes("--local"),
  full = process.argv.includes("--full");
const base = "https://ll2rawll.github.io/WrkCord/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
  }),
  errors = [];
page.setDefaultTimeout(15000);
page.on("pageerror", (e) => errors.push(e.message));
await fs.mkdir("media/work/features", { recursive: true });
if (local)
  await page.route("https://ll2rawll.github.io/WrkCord/**", async (route) => {
    const u = new URL(route.request().url()),
      relative = u.pathname.slice("/WrkCord/".length) || "index.html";
    const file = path.resolve("website/dist", relative);
    if (!file.startsWith(path.resolve("website/dist") + path.sep))
      return route.abort();
    const mime =
      {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".mp4": "video/mp4",
        ".vtt": "text/vtt",
        ".webp": "image/webp",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
      }[path.extname(file)] || "application/octet-stream";
    try {
      const body = await fs.readFile(file);
      const range = route
        .request()
        .headers()
        ["range"]?.match(/^bytes=(\d+)-(\d*)$/);
      if (range) {
        const start = Number(range[1]),
          end = Math.min(
            body.length - 1,
            range[2] ? Number(range[2]) : body.length - 1,
          );
        await route.fulfill({
          status: 206,
          contentType: mime,
          headers: {
            "accept-ranges": "bytes",
            "content-range": `bytes ${start}-${end}/${body.length}`,
          },
          body: body.subarray(start, end + 1),
        });
      } else await route.fulfill({ status: 200, contentType: mime, body });
    } catch {
      await route.continue();
    }
  });
try {
  await page.goto(`${base}?tour=5`, { waitUntil: "networkidle" });
  await expect(page.locator(".tour-chapter")).toHaveCount(chapters.length - 1);
  await expect(
    page.getByRole("link", { name: "30-second workflow demo", exact: true }),
  ).toHaveAttribute("href", "assets/wrkcord-workflow-v4.mp4");
  for (const [width, height, videoWidth, videoHeight] of [
    [1440, 1000, 1920, 1080],
    [390, 844, 1080, 1920],
  ]) {
    await page.setViewportSize({ width, height });
    await page.getByRole("button", { name: /Watch the film/ }).click();
    await page.waitForFunction((w) => {
      const v = document.querySelector("video");
      return v.videoWidth === w && v.currentTime > 0.15;
    }, videoWidth);
    const meta = await page.locator("video").evaluate((v) => ({
      width: v.videoWidth,
      height: v.videoHeight,
      seconds: v.duration,
      src: v.currentSrc,
    }));
    expect(meta).toMatchObject({
      width: videoWidth,
      height: videoHeight,
      seconds: duration,
    });
    if (full) {
      await page.waitForFunction(
        () => document.querySelector("video").ended,
        null,
        { timeout: 105000 },
      );
      console.log(`Complete ${width}px playback passed.`);
    }
    await page.keyboard.press("Escape");
    await expect(page.locator("dialog")).not.toBeVisible();
    expect(await page.locator("video").evaluate((v) => v.paused)).toBe(true);
    if ((await page.locator(".tour-index").getAttribute("open")) === null)
      await page.getByText("Explore every feature", { exact: true }).click();
    const targetChapters =
      width === 1440
        ? chapters.slice(0, -1)
        : [chapters[5], chapters[10], chapters[17]];
    for (const chapter of targetChapters) {
      console.log(`Checking chapter ${chapter.id} at ${chapter.at}s`);
      await page.locator(`.tour-chapter[data-time="${chapter.at}"]`).click();
      await page.waitForFunction((at) => {
        const v = document.querySelector("video");
        return !v.seeking && v.currentTime >= at && v.currentTime < at + 1.5;
      }, chapter.at);
      await page.keyboard.press("Escape");
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    console.log(
      `${width}px: responsive source, chapter seeks, pause/close, and layout passed.`,
    );
  }
  await page.locator('.tour-chapter[data-time="70"]').click();
  await page.waitForFunction(
    () => document.querySelector("video").currentTime >= 70,
  );
  await page.locator("video").evaluate((v) => v.pause());
  await page.screenshot({ path: "media/work/features/live-phone.png" });
  await page.locator("video").evaluate((v) => {
    v.textTracks[0].mode = "hidden";
  });
  await page.waitForFunction(
    () => document.querySelector("video").textTracks[0].cues?.length === 19,
  );
  expect(errors).toEqual([]);
  console.log("19 caption cues loaded; no page errors.");
} catch (error) {
  console.error(
    await page
      .locator("video")
      .evaluate((v) => ({
        time: v.currentTime,
        seeking: v.seeking,
        ready: v.readyState,
        src: v.currentSrc,
        error: v.error?.message,
      })),
  );
  await page.screenshot({ path: "media/work/features/site-check-error.png" });
  throw error;
} finally {
  await browser.close();
}
