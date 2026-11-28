/** Capture a complete, verified workflow for the feature-demo trailer. */
import { chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { createCompanion } from "../../apps/companion/server.mjs";
import { createRelay } from "../../apps/relay/server.mjs";
const out = "media/work/demo";
await fs.mkdir(`${out}/raw`, { recursive: true });
const directory = await fs.mkdtemp(path.join(os.tmpdir(), "wrkcord-demo-")),
  project = path.join(directory, "orbit-timer");
await fs.mkdir(`${project}/src`, { recursive: true });
await fs.mkdir(`${project}/tests`);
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
const recordings = {},
  clips = [],
  proof = {};
let current = null;
async function actor(name) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 3,
    reducedMotion: "reduce",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const epoch = Date.now();
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  recordings[name] = { context, page, epoch };
  return page;
}
const page = await actor("host");
async function click(p, locator) {
  const b = await locator.boundingBox();
  if (current && b)
    current.events.push({
      t: (Date.now() - current.at) / 1000,
      x: b.x + b.width / 2,
      y: b.y + b.height / 2,
      actor: p === page ? "host" : "guest",
    });
  await locator.click();
}
async function dismiss(p = page) {
  const b = p.getByRole("button", { name: "Dismiss notification" });
  if (await b.isVisible()) await b.click();
}
async function clip(name, action, min = 4, actors = ["host"]) {
  const c = { name, at: Date.now(), events: [], actors, frames: {} };
  current = c;
  let running = true;
  const recorders = actors.map(async (actor) => {
    const p = recordings[actor].page,
      dir = `${out}/frames/${name}-${actor}`;
    await fs.mkdir(dir, { recursive: true });
    c.frames[actor] = [];
    while (running) {
      const begin = Date.now(),
        file = String(c.frames[actor].length).padStart(4, "0") + ".jpg";
      await p.screenshot({
        path: `${dir}/${file}`,
        type: "jpeg",
        quality: 97,
        caret: "initial",
      });
      c.frames[actor].push({
        file,
        t: ((begin + Date.now()) / 2 - c.at) / 1000,
      });
      await new Promise((resolve) => setTimeout(resolve, 35));
    }
  });
  try {
    await page.waitForTimeout(180);
    await action();
    const left = min * 1000 - (Date.now() - c.at);
    if (left > 0) await page.waitForTimeout(left);
  } finally {
    running = false;
    await Promise.all(recorders);
  }
  c.duration = (Date.now() - c.at) / 1000;
  clips.push(c);
  for (const actor of actors)
    await recordings[actor].page.screenshot({
      path: `${out}/${name}-${actor}.png`,
      caret: "initial",
    });
  current = null;
  console.log(
    `Captured ${name} (${c.duration.toFixed(1)}s, ${c.frames[actors[0]].length} high-resolution frames)`,
  );
}
async function selectWord(p, line, word, text = source) {
  const input = p.locator(".monaco-editor textarea").first();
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
try {
  await page.goto(local);
  await page
    .getByRole("button", { name: "Connect companion", exact: true })
    .click();
  await page.getByLabel("Companion URL").fill(local);
  await clip(
    "connect",
    async () => {
      await page
        .getByLabel("One-time pairing code from your terminal")
        .pressSequentially(companion.pairingCode, { delay: 35 });
      await click(page, page.getByRole("button", { name: "Pair companion" }));
      await expect(
        page.getByText("Companion connected", { exact: true }),
      ).toBeVisible();
    },
    4.3,
  );
  await dismiss();
  await page.getByRole("button", { name: "▸ src", exact: true }).click();
  await page.getByRole("button", { name: "◇ timer.js", exact: true }).click();
  await page
    .getByRole("button", { name: "Close welcome.ts", exact: true })
    .click();
  await page.waitForTimeout(500);
  await selectWord(page, 4, "round");
  await clip(
    "edit",
    async () => {
      await page.waitForTimeout(800);
      await page.keyboard.type("floor", { delay: 190 });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(500);
      await page.keyboard.press("Control+s");
      await expect(
        page.getByText("Saved src/timer.js", { exact: true }),
      ).toBeVisible();
    },
    5.8,
  );
  const saved = await fs.readFile(`${project}/src/timer.js`, "utf8");
  if (!saved.includes("Math.floor(seconds / 60)"))
    throw new Error("The edit did not fix the function.");
  proof.savedEdit = true;
  await dismiss();
  await page
    .getByRole("button", { name: "Trust project", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Trust this project", exact: true })
    .click();
  await expect(
    page.getByText("Project trusted for local tools", { exact: true }),
  ).toBeVisible();
  await dismiss();
  await page.getByRole("button", { name: "terminal", exact: true }).click();
  await page.locator(".xterm").waitFor();
  await page.waitForTimeout(500);
  await page.locator(".xterm-helper-textarea").focus();
  await page.keyboard.type("export PS1='orbit-timer $ '; clear");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  await clip(
    "tests",
    async () => {
      await page.keyboard.type("npm test", { delay: 140 });
      await page.keyboard.press("Enter");
      await expect(page.locator(".xterm-screen")).toContainText("pass 3");
    },
    5.5,
  );
  const after = spawnSync("npm", ["test"], { cwd: project, encoding: "utf8" });
  if (after.status !== 0)
    throw new Error("The corrected project tests failed.");
  proof.tests = { before: before.status, after: after.status, count: 3 };
  await fs.writeFile(`${out}/passed-test.txt`, after.stdout);
  await page
    .getByRole("button", { name: "Source control", exact: true })
    .click();
  await page.waitForTimeout(300);
  await clip(
    "diff",
    async () => {
      await click(page, page.locator(".git-file").getByRole("button").first());
      await expect(page.locator(".output")).toContainText(
        "-  const minutes = Math.round",
      );
      await page.waitForTimeout(500);
      await page.locator(".bottom-content").hover();
      await page.mouse.wheel(0, 155);
      await page.waitForTimeout(400);
    },
    3.5,
  );
  await clip(
    "commit",
    async () => {
      await click(
        page,
        page.getByRole("button", { name: "Stage src/timer.js", exact: true }),
      );
      await dismiss();
      await page
        .getByLabel("Commit message")
        .pressSequentially("Fix timer rounding", { delay: 65 });
      await click(
        page,
        page.getByRole("button", {
          name: "Commit staged changes",
          exact: true,
        }),
      );
      await expect(
        page.getByText("Git commit completed", { exact: true }),
      ).toBeVisible();
    },
    5.0,
  );
  proof.commit = execFileSync("git", ["log", "-1", "--format=%s"], {
    cwd: project,
    encoding: "utf8",
  }).trim();
  if (proof.commit !== "Fix timer rounding")
    throw new Error("No real commit was created.");
  await dismiss();
  await page
    .getByRole("button", { name: "problems", exact: false })
    .first()
    .click();
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page
    .getByRole("button", { name: "Create session", exact: true })
    .click();
  await page.getByLabel("Session name").fill("Orbit Timer");
  await page.getByLabel("Your display name").fill("You");
  await page.getByLabel("Relay URL", { exact: true }).fill(remote);
  await page
    .getByLabel("Relay administrator credential", { exact: true })
    .fill(relay.adminToken);
  await page
    .getByRole("button", { name: "Create session", exact: true })
    .last()
    .click();
  await expect(page.locator(".session-status")).toContainText("online");
  await dismiss();
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  await clip(
    "invite",
    async () => {
      await page
        .getByRole("combobox", { name: "Access", exact: true })
        .selectOption("editor");
      await click(
        page,
        page.getByRole("button", { name: "Create invitation", exact: true }),
      );
      await expect(page.getByLabel("Invitation link")).toBeVisible();
    },
    3.5,
  );
  const invitation = await page.getByLabel("Invitation link").inputValue();
  await page.getByRole("button", { name: "Close dialog" }).click();
  const guest = await actor("guest");
  await guest.goto(invitation);
  await guest.getByLabel("Your display name").fill("Maya");
  await clip(
    "join",
    async () => {
      await click(
        guest,
        guest.getByRole("button", { name: "Join session", exact: true }),
      );
      await expect(guest.locator(".session-status")).toContainText("online");
      await expect(
        page.getByText("Maya", { exact: true }).first(),
      ).toBeVisible();
    },
    3.5,
    ["host", "guest"],
  );
  await dismiss(page);
  await dismiss(guest);
  await page
    .getByRole("button", { name: "Close review panel", exact: true })
    .click();
  await guest
    .getByRole("button", { name: "Close review panel", exact: true })
    .click();
  const sessionSource = saved;
  await selectWord(guest, 9, "4", sessionSource);
  await clip(
    "collaborate",
    async () => {
      await page.waitForTimeout(700);
      await guest.keyboard.type("8", { delay: 160 });
      await expect(page.locator(".view-lines")).toContainText("TEAM_LIMIT = 8");
      await page.waitForTimeout(600);
      await guest.keyboard.press("Control+End");
      await guest.keyboard.type("// Ready for eight teammates.", { delay: 65 });
      await expect(page.locator(".view-lines")).toContainText(
        "Ready for eight teammates.",
      );
    },
    5.5,
    ["host", "guest"],
  );
  proof.collaboration = await page.locator(".view-lines").textContent();
  await clip(
    "checkpoint",
    async () => {
      await click(
        page,
        page.getByRole("button", { name: "Checkpoint", exact: true }),
      );
      await page
        .getByRole("textbox", { name: "Name checkpoint", exact: true })
        .fill("Team limit reviewed");
      await click(
        page,
        page.getByRole("button", { name: "Continue", exact: true }),
      );
      await expect(
        guest.getByText("Team limit reviewed", { exact: false }).first(),
      ).toBeVisible();
    },
    3.5,
    ["host", "guest"],
  );
  await dismiss();
  await page.getByRole("button", { name: "↗ Share", exact: true }).click();
  await page
    .getByLabel("Title", { exact: true })
    .fill("Orbit Timer · ready to review");
  await page
    .getByRole("combobox", { name: "Content", exact: true })
    .selectOption("current");
  await page
    .getByRole("combobox", { name: "Artifact type", exact: true })
    .selectOption("snapshot");
  await page.getByLabel("Relay URL", { exact: true }).fill(remote);
  // Close the preview using the real control so the sharing actions fit on screen.
  await page
    .getByText("Current editor preview · src/timer.js", { exact: true })
    .click();
  await clip(
    "share",
    async () => {
      await click(
        page,
        page.getByRole("button", {
          name: "Copy Discord code block",
          exact: true,
        }),
      );
      await expect(page.locator(".notice-message")).toContainText(
        "Code copied",
      );
      await page.waitForTimeout(500);
      await click(
        page,
        page.getByRole("button", { name: "Create link", exact: true }),
      );
      await expect(page.getByLabel("Share link")).toBeVisible();
    },
    4.8,
  );
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  if (
    !clipboard.includes("```javascript") ||
    !clipboard.includes("TEAM_LIMIT = 8")
  )
    throw new Error("Copied code block was incorrect.");
  proof.codeBlockCopied = true;
  const shareLink = await page.getByLabel("Share link").inputValue();
  const viewer = await actor("viewer");
  await clip(
    "artifact",
    async () => {
      await viewer.goto(shareLink);
      await expect(viewer.locator("body")).toContainText(
        "Orbit Timer · ready to review",
      );
    },
    4,
    ["viewer"],
  );
  proof.artifactOpened = true;
  // Never write invitation or artifact credentials to the published metadata.
  for (const recording of Object.values(recordings))
    await recording.context.close();
  for (const c of clips) delete c.at;
  await fs.writeFile(
    `${out}/capture.json`,
    JSON.stringify(
      { width: 1440, height: 900, deviceScaleFactor: 3, clips, proof },
      null,
      2,
    ),
  );
  console.log("Verified and captured the complete workflow.");
} catch (error) {
  await page.screenshot({ path: `${out}/capture-error.png` }).catch(() => {});
  throw error;
} finally {
  await browser.close();
  await companion.close();
  await relay.close();
  await fs.rm(directory, { recursive: true, force: true });
}
