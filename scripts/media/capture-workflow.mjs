/** Capture the real plugin inside a local, clearly labeled Discord UI recreation. */
import http from "node:http";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { createCompanion } from "../../apps/companion/server.mjs";
import { createRelay } from "../../apps/relay/server.mjs";
const out = "media/work/workflow";
await fs.mkdir(`${out}/raw`, { recursive: true });
const directory = await fs.mkdtemp(path.join(os.tmpdir(), "wrkcord-demo-")),
  project = path.join(directory, "orbit-timer");
await fs.mkdir(`${project}/src`, { recursive: true });
await fs.mkdir(`${project}/tests`);
await fs.copyFile("scripts/media/orbit-preview.html", `${project}/index.html`);
const source = [
  "// Orbit Timer — a shared focus timer.",
  "",
  "export function formatTime(seconds) {",
  "  const minutes = Math.round(seconds / 60);",
  "  const remainder = seconds % 60;",
  '  return `${minutes}:${String(remainder).padStart(2, "0")}`;',
  "}",
  "",
  "export const TEAM_LIMIT = 4;",
  "",
].join("\n");
await fs.writeFile(`${project}/src/timer.js`, source);
await fs.writeFile(
  `${project}/package.json`,
  JSON.stringify(
    {
      name: "orbit-timer",
      type: "module",
      private: true,
      scripts: { test: "node --test --test-reporter=spec tests/timer.test.js" },
    },
    null,
    2,
  ),
);
await fs.writeFile(
  `${project}/tests/timer.test.js`,
  [
    "import { test } from 'node:test';",
    "import assert from 'node:assert/strict';",
    "import { formatTime } from '../src/timer.js';",
    "test('zero seconds becomes 0:00', () => assert.equal(formatTime(0), '0:00'));",
    "test('65 seconds becomes 1:05', () => assert.equal(formatTime(65), '1:05'));",
    "test('95 seconds becomes 1:35', () => assert.equal(formatTime(95), '1:35'));",
    "",
  ].join("\n"),
);
await fs.writeFile(
  `${project}/README.md`,
  "# Orbit Timer\nA small, real test project for the WrkCord feature demonstration.\n",
);
for (const args of [
  ["init", "-b", "main"],
  ["config", "user.name", "WrkCord Demo"],
  ["config", "user.email", "demo@example.invalid"],
  ["add", "."],
  ["commit", "-m", "Add the focus timer"],
])
  execFileSync("git", args, { cwd: project, stdio: "ignore" });
const before = spawnSync("npm", ["test"], { cwd: project, encoding: "utf8" });
if (before.status === 0)
  throw new Error("The demo must begin with a real failing test.");
await fs.writeFile(`${out}/initial-test.txt`, before.stdout);
const companion = await createCompanion({
  port: 0,
  roots: [project],
  dataDir: `${directory}/local`,
});
const relay = await createRelay({ port: 0, dataDir: `${directory}/relay` });
const local = `http://127.0.0.1:${companion.port}`,
  remote = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const server = http.createServer(async (req, res) => {
  if (req.url.startsWith("/bug.png")) {
    res.setHeader("Content-Type", "image/png");
    res.end(await fs.readFile(`${out}/bug.png`));
  } else if (req.url === "/plugin.js") {
    res.setHeader("Content-Type", "application/javascript");
    res.end(await fs.readFile("dist/WrkCord.plugin.js"));
  } else if (req.url === "/Inter.ttf") {
    res.setHeader("Content-Type", "font/ttf");
    res.end(await fs.readFile("media/assets/Inter.ttf"));
  } else {
    res.setHeader("Content-Type", "text/html");
    res.end(await fs.readFile("scripts/media/discord-workflow-stage.html"));
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const context = await browser.newContext({
  viewport: { width: 2880, height: 1800 },
  recordVideo: { dir: `${out}/raw`, size: { width: 2880, height: 1800 } },
  permissions: ["clipboard-read", "clipboard-write"],
});
const epoch = Date.now();
const page = await context.newPage();
page.setDefaultTimeout(20000);
const ui = page.frameLocator("#discord-workbench-shell iframe");
const clips = [],
  proof = {
    actualPlugin: true,
    discordSurroundings: "local UI recreation",
    externalMessagesSent: 0,
  };
let current;
const actors = { host: { file: "source.webm", scale: 2, offset: 0 } };
let guestContext, guest, guestVideo;
const preview = ui.frameLocator('iframe[title="Sandboxed project preview"]');
const regions = {};
async function dismiss(root = ui) {
  const b = root.getByRole("button", { name: "Dismiss notification" });
  if (await b.isVisible()) await b.dispatchEvent("click");
}
async function click(loc) {
  const pos = await loc.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return {
      x: b.x + b.width / 2,
      y: b.y + b.height / 2,
      framed: window.parent !== window,
    };
  });
  if (current)
    current.events.push({
      t: (Date.now() - current.at) / 1000,
      x: pos.framed ? pos.x + 74 : pos.x / 2,
      y: pos.framed ? pos.y + 38 : pos.y / 2,
    });
  await loc.focus();
  await loc.dispatchEvent("click");
}
async function clip(name, action, min = 4, recordedActors = ["host"]) {
  current = {
    name,
    start: (Date.now() - epoch) / 1000,
    at: Date.now(),
    events: [],
    actors: recordedActors,
  };
  await page.waitForTimeout(350);
  await action();
  await page.waitForTimeout(
    Math.max(500, min * 1000 - (Date.now() - current.at)),
  );
  current.duration = (Date.now() - current.at) / 1000;
  await page.screenshot({ path: `${out}/${name}.png`, caret: "initial" });
  delete current.at;
  clips.push(current);
  await fs.writeFile(
    `${out}/capture-progress.json`,
    JSON.stringify(clips, null, 2),
  );
  current = null;
  console.log(`Captured ${name}`);
}
async function selectWord(root, p, line, word, text = source) {
  const input = root.locator(".monaco-editor textarea").first();
  await input.focus();
  await p.keyboard.press("Control+Home");
  for (let i = 1; i < line; i++) await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Home");
  await p.keyboard.press("Home");
  const col = text.split("\n")[line - 1].indexOf(word);
  for (let i = 0; i < col; i++) await p.keyboard.press("ArrowRight");
  for (let i = 0; i < word.length; i++)
    await p.keyboard.press("Shift+ArrowRight");
}
async function appPreview() {
  await ui
    .getByRole("button", { name: "Tools", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Static preview", exact: false })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Open preview", exact: true })
    .dispatchEvent("click");
  await expect(preview.locator("#clock")).toBeVisible();
  regions.preview = await ui
    .locator('iframe[title="Sandboxed project preview"]')
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x + 74, y: r.y + 38, w: r.width, h: r.height };
    });
}
async function activateTimer(root) {
  await root
    .locator(".file-row")
    .filter({ hasText: "src/timer.js" })
    .dispatchEvent("click");
}
try {
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page
    .getByRole("button", { name: "Open WrkCord", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Connect companion", exact: true })
    .dispatchEvent("click");
  await ui.getByLabel("Companion URL").fill(local);
  await ui
    .getByLabel("One-time pairing code from your terminal")
    .fill(companion.pairingCode);
  await ui
    .getByRole("button", { name: "Pair companion" })
    .dispatchEvent("click");
  await expect(
    ui.getByText("Companion connected", { exact: true }),
  ).toBeVisible();
  await dismiss();
  await ui
    .getByRole("button", { name: "◇ index.html", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "◇ package.json", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "▸ tests", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "◇ timer.test.js", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "▸ src", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "◇ timer.js", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Close welcome.ts", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Trust project", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Trust this project", exact: true })
    .dispatchEvent("click");
  await expect(
    ui.getByText("Project trusted for local tools", { exact: true }),
  ).toBeVisible();
  await dismiss();
  await appPreview();
  await expect(preview.locator("#clock")).toHaveText("2:35");
  await clip("broken", async () => {}, 3);
  const full = await loadImage(await page.screenshot()),
    r = regions.preview,
    crop = createCanvas(Math.round(r.w * 2), Math.round(r.h * 2));
  crop
    .getContext("2d")
    .drawImage(
      full,
      r.x * 2,
      r.y * 2,
      r.w * 2,
      r.h * 2,
      0,
      0,
      r.w * 2,
      r.h * 2,
    );
  await fs.writeFile(`${out}/bug.png`, crop.toBuffer("image/png"));
  proof.previewBefore = "2:35";
  await ui
    .getByRole("button", { name: "Close dialog", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Explorer", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Return to Discord chat", exact: true })
    .dispatchEvent("click");
  await page.locator("#bug-image").evaluate((el) => {
    el.src = "/bug.png";
  });
  await page.locator("#bug-image").evaluate((el) => el.decode());
  await clip("chat-problem", async () => {}, 3.8);
  await clip(
    "open",
    async () => {
      await page.waitForTimeout(500);
      await click(
        page.getByRole("button", { name: "Open WrkCord", exact: true }),
      );
    },
    3.2,
  );
  await selectWord(ui, page, 4, "round");
  await clip(
    "edit",
    async () => {
      await page.waitForTimeout(400);
      await page.keyboard.type("floor", { delay: 170 });
      await page.keyboard.press("Escape");
      await page.keyboard.press("Control+s");
      await expect(
        ui.getByText("Saved src/timer.js", { exact: true }),
      ).toBeVisible();
    },
    4.4,
  );
  const saved = await fs.readFile(`${project}/src/timer.js`, "utf8");
  if (!saved.includes("Math.floor(seconds / 60)"))
    throw Error("Edit did not reach disk");
  proof.savedEdit = true;
  await dismiss();
  await appPreview();
  await expect(preview.locator("#clock")).toHaveText("1:35");
  proof.previewAfter = "1:35";
  await clip(
    "working",
    async () => {
      await page.waitForTimeout(700);
      await preview
        .getByRole("button", { name: "Start focus", exact: true })
        .dispatchEvent("click");
      await expect(preview.locator("#clock")).toHaveText("1:34");
    },
    4.6,
  );
  proof.previewRuns = true;
  await ui
    .getByRole("button", { name: "Close dialog", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Explorer", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "terminal", exact: true })
    .dispatchEvent("click");
  await ui.locator(".xterm").waitFor();
  await page.waitForTimeout(600);
  await ui.locator(".xterm-helper-textarea").focus();
  await page.keyboard.type("export PS1='orbit $ '; clear");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await clip(
    "test",
    async () => {
      await ui.locator(".xterm-helper-textarea").focus();
      await page.keyboard.type("npm test", { delay: 110 });
      await page.keyboard.press("Enter");
      await expect(ui.locator(".xterm-screen")).toContainText("pass 3");
    },
    5.3,
  );
  const after = spawnSync("npm", ["test"], { cwd: project, encoding: "utf8" });
  if (after.status !== 0) throw Error("Project tests failed");
  proof.tests = { before: before.status, after: after.status, count: 3 };
  await ui
    .getByRole("button", { name: "problems", exact: false })
    .first()
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Sessions", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "Create session", exact: true })
    .dispatchEvent("click");
  await ui.getByLabel("Session name").fill("Orbit Timer");
  await ui.getByLabel("Your display name").fill("You");
  await ui.getByLabel("Relay URL", { exact: true }).fill(remote);
  await ui
    .getByLabel("Relay administrator credential", { exact: true })
    .fill(relay.adminToken);
  await ui
    .getByRole("button", { name: "Create session", exact: true })
    .last()
    .dispatchEvent("click");
  await expect(ui.locator(".session-status")).toContainText("online");
  await dismiss();
  await ui
    .getByRole("button", { name: "Invite", exact: true })
    .dispatchEvent("click");
  await ui
    .getByRole("combobox", { name: "Access", exact: true })
    .selectOption("editor");
  await ui
    .getByRole("button", { name: "Create invitation", exact: true })
    .dispatchEvent("click");
  const invitation = await ui.getByLabel("Invitation link").inputValue();
  await ui.getByRole("button", { name: "Close dialog" }).dispatchEvent("click");
  guestContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    recordVideo: { dir: `${out}/raw`, size: { width: 1440, height: 900 } },
  });
  actors.guest = {
    file: "guest.webm",
    scale: 1,
    offset: (Date.now() - epoch) / 1000,
  };
  guest = await guestContext.newPage();
  guestVideo = guest.video();
  guest.setDefaultTimeout(20000);
  await guest.goto(invitation);
  await guest.getByLabel("Your display name").fill("Maya");
  await guest
    .getByRole("button", { name: "Join session", exact: true })
    .dispatchEvent("click");
  await expect(guest.locator(".session-status")).toContainText("online");
  await expect(ui.getByText("Maya", { exact: true }).first()).toBeVisible();
  await dismiss();
  await dismiss(guest);
  for (const root of [ui, guest]) {
    await root
      .getByRole("button", { name: "Close review panel", exact: true })
      .dispatchEvent("click");
    await activateTimer(root);
  }
  await selectWord(guest, guest, 9, "4", saved);
  await clip(
    "together",
    async () => {
      await page.waitForTimeout(800);
      await guest.keyboard.type("8");
      await expect(ui.locator(".view-lines")).toContainText("TEAM_LIMIT = 8");
      await guest.keyboard.press("Control+End");
      await guest.keyboard.type("// Room for the whole team.", { delay: 90 });
      await expect(ui.locator(".view-lines")).toContainText(
        "Room for the whole team.",
      );
    },
    6.5,
    ["host", "guest"],
  );
  proof.collaboration = await ui.locator(".view-lines").textContent();
  await ui
    .getByRole("button", { name: "Close src/timer.js", exact: true })
    .first()
    .dispatchEvent("click");
  await ui
    .getByRole("button", { name: "↗ Share", exact: true })
    .dispatchEvent("click");
  await ui
    .getByLabel("Title", { exact: true })
    .fill("Orbit Timer — fixed and tested");
  await ui
    .getByRole("combobox", { name: "Content", exact: true })
    .selectOption("open");
  await ui
    .getByRole("combobox", { name: "Artifact type", exact: true })
    .selectOption("snapshot");
  await ui.getByLabel("Relay URL", { exact: true }).fill(remote);
  await ui
    .getByText("Current editor preview · src/timer.js", { exact: true })
    .dispatchEvent("click");
  await clip(
    "share",
    async () => {
      await click(ui.getByRole("button", { name: "Create link", exact: true }));
      await expect(ui.getByLabel("Share link")).toBeVisible();
      await click(ui.getByRole("button", { name: "Copy link", exact: true }));
    },
    4.8,
  );
  const shareLink = await ui.getByLabel("Share link").inputValue();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  if (clipboard !== shareLink) throw Error("Link clipboard mismatch");
  proof.projectLinkCopied = true;
  await ui
    .getByRole("button", { name: "Close dialog", exact: true })
    .dispatchEvent("click");
  await dismiss();
  await page.waitForTimeout(2200);
  await clip(
    "return",
    async () => {
      await click(
        ui.getByRole("button", { name: "Return to Discord chat", exact: true }),
      );
      await page.getByRole("textbox", { name: "Message build-room" }).focus();
      await page.keyboard.press("Control+v");
      await page.keyboard.press("Enter");
      await expect(page.locator(".project-link")).toBeVisible();
    },
    3.7,
  );
  if ((await page.evaluate(() => window.lastLocalMessage)) !== shareLink)
    throw Error("Stage message mismatch");
  proof.pastedIntoLocalStage = true;
  await clip("chat-result", async () => {}, 3.5);
  await page.goto(shareLink);
  await page.addStyleTag({ content: "html{zoom:2;width:50vw;height:50vh}" });
  await expect(
    page.getByText("Opened Orbit Timer — fixed and tested", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Close welcome.ts", exact: true })
    .dispatchEvent("click");
  await dismiss(page);
  const paths = await page.locator(".tab>button:first-child").allTextContents();
  proof.artifactFiles = paths;
  if (
    !["index.html", "package.json", "timer.test.js", "timer.js"].every((name) =>
      paths.some((t) => t.includes(name)),
    )
  )
    throw Error("Project snapshot missing files");
  await page
    .locator(".tab>button:first-child")
    .filter({ hasText: "timer.js" })
    .first()
    .dispatchEvent("click");
  await clip(
    "artifact",
    async () => {
      await expect(page.locator(".view-lines")).toContainText("TEAM_LIMIT = 8");
      await page.waitForTimeout(700);
      await page
        .locator(".tab>button:first-child")
        .filter({ hasText: "timer.test.js" })
        .dispatchEvent("click");
      await expect(page.locator(".view-lines")).toContainText("95 seconds");
    },
    4.6,
  );
  proof.artifactOpened = true;
  const sharedURL = new URL(shareLink),
    params = new URLSearchParams(sharedURL.hash.slice(1));
  const artifact = await (
    await fetch(
      `${remote}/api/artifact?id=${encodeURIComponent(params.get("artifact"))}`,
      { headers: { Authorization: `Bearer ${params.get("access")}` } },
    )
  ).json();
  const received = `${directory}/received-project`;
  await fs.mkdir(received, { recursive: true });
  for (const file of artifact.files) {
    const dest = path.join(received, file.path);
    if (!dest.startsWith(received + "/")) throw Error("Invalid received path");
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, file.text);
  }
  const receivedTest = spawnSync("npm", ["test"], {
    cwd: received,
    encoding: "utf8",
  });
  if (receivedTest.status !== 0)
    throw Error("Shared project does not pass its tests");
  proof.sharedProjectTestsPass = true;
  proof.sharedFileCount = artifact.files.length;

  const video = page.video();
  await context.close();
  await video.saveAs(`${out}/source.webm`);
  await guestContext.close();
  await guestVideo.saveAs(`${out}/guest.webm`);
  await fs.writeFile(
    `${out}/capture.json`,
    JSON.stringify(
      { width: 1440, height: 900, actors, regions, clips, proof },
      null,
      2,
    ),
  );
  console.log("Verified workflow:", JSON.stringify(proof));
} catch (error) {
  console.error(error);
  await page.screenshot({ path: `${out}/error.png` }).catch(() => {});
  throw error;
} finally {
  await browser.close();
  await companion.close();
  await relay.close();
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(directory, { recursive: true, force: true });
}
