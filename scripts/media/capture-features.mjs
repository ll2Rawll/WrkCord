/** Capture the real plugin inside a local, clearly labeled Discord UI recreation. */
import http from "node:http";
import { chromium, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { createCompanion } from "../../apps/companion/server.mjs";
import { createRelay } from "../../apps/relay/server.mjs";
const out = "media/work/features";
const part = Number(process.env.FEATURE_PART || 1);
if (![1, 2, 3].includes(part))
  throw new Error("FEATURE_PART must be 1, 2, or 3");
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
  "  const minutes = Math.floor(seconds / 60);",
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
await fs.mkdir(`${project}/.workbench`);
await fs.writeFile(
  `${project}/.workbench/tasks.json`,
  JSON.stringify({
    tasks: [
      {
        label: "Test Orbit Timer",
        executable: "node",
        argv: ["--test", "tests/timer.test.js"],
      },
    ],
  }),
);
await fs.writeFile(
  `${project}/src/debug.mjs`,
  "const seconds = 95;\nconst minutes = Math.floor(seconds / 60);\nconst remainder = seconds % 60;\nconsole.log({ minutes, remainder });\nsetInterval(() => {}, 1000);\n",
);
await fs.writeFile(
  `${project}/src/settings.ts`,
  'export interface Settings {\n  duration: number;\n  theme: "sage" | "violet";\n}\n\nconst settings: Settings = { duration: 95, theme: "sage" };\nsettings.duration = "ninety-five";\n',
);
const { DatabaseSync } = await import("node:sqlite");
const database = new DatabaseSync(`${project}/orbit.sqlite`);
database.exec(
  "CREATE TABLE sessions (name TEXT, duration INTEGER, status TEXT); INSERT INTO sessions VALUES ('Design review',95,'done'),('Build together',1500,'active'),('Ship Orbit',900,'planned');",
);
database.close();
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
  if (req.url === "/demo-api") {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        project: "Orbit Timer",
        status: "ready",
        collaborators: 4,
      }),
    );
  } else if (req.url.startsWith("/bug.png")) {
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
    res.end(await fs.readFile("scripts/media/discord-features-stage.html"));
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
let guestContext, guest;
const preview = ui.frameLocator('iframe[title="Sandboxed project preview"]');
async function dismiss(root = ui) {
  const b = root.getByRole("button", { name: "Dismiss notification" });
  if (await b.isVisible()) await b.dispatchEvent("click");
}
async function region(locator) {
  if (!locator) return { x: 74, y: 38, w: 1292, h: 824 };
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + 74, y: r.y + 38, w: r.width, h: r.height };
  });
}
async function shot(
  name,
  action = async () => {},
  focus = null,
  minimum = 3.2,
) {
  if (await page.locator("#discord-workbench-shell iframe").count())
    await dismiss();
  const start = (Date.now() - epoch) / 1000;
  await page.screenshot({ path: `${out}/${name}-before.png` });
  await action();
  await page.waitForTimeout(
    Math.max(700, minimum * 1000 - (Date.now() - epoch - start * 1000)),
  );
  const crop = await region(focus);
  await page.screenshot({ path: `${out}/${name}.png`, caret: "initial" });
  const item = {
    name,
    start,
    duration: (Date.now() - epoch) / 1000 - start,
    crop,
  };
  clips.push(item);
  await fs.writeFile(
    `${out}/progress.json`,
    JSON.stringify({ clips, proof }, null, 2),
  );
  console.log(`Captured ${name}: ${item.duration.toFixed(1)}s`);
}
const btn = (name, root = ui) =>
  root.getByRole("button", { name, exact: true });
const hit = async (name, root = ui) => {
  await btn(name, root).dispatchEvent("click");
};
const close = async () => {
  if (await btn("Close dialog").isVisible()) await hit("Close dialog");
  await dismiss();
};
const toolsPanel = async () => {
  await close();
  await hit("Tools");
};
const input = () => ui.locator(".monaco-editor textarea").first();
async function openFile(name) {
  await hit("Explorer");
  await hit(`◇ ${name}`);
}
async function setText(text) {
  await input().focus();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(text);
}
async function takeDialog(name, action) {
  await shot(name, action, ui.getByRole("dialog"));
  await close();
}
try {
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  if (part === 1)
    await shot(
      "launch",
      async () => {
        await hit("Open WrkCord", page);
        await expect(ui.locator(".monaco-editor")).toBeVisible();
      },
      null,
      3.5,
    );
  else await hit("Open WrkCord", page);
  await hit("Connect companion");
  await ui.getByLabel("Companion URL").fill(local);
  await ui
    .getByLabel("One-time pairing code from your terminal")
    .fill(companion.pairingCode);
  await hit("Pair companion");
  await expect(
    ui.getByText("Companion connected", { exact: true }),
  ).toBeVisible();
  await dismiss();
  await hit("Trust project");
  await hit("Trust this project");
  await dismiss();
  await hit("▸ src");
  await hit("◇ timer.js");
  await hit("Close welcome.ts");
  await hit("◇ index.html");
  await hit("◇ package.json");
  await hit("▸ tests");
  await hit("◇ timer.test.js");
  await hit("◇ timer.js");
  if (part === 1) {
    await shot(
      "editor",
      async () => {
        await input().focus();
        await page.keyboard.press("Control+End");
        await page.keyboard.type("// Built together, right here.", {
          delay: 65,
        });
        await page.keyboard.press("Control+s");
        await expect(
          ui.getByText("Saved src/timer.js", { exact: true }),
        ).toBeVisible();
      },
      ui.locator(".main"),
    );
    proof.savedEdit = (
      await fs.readFile(`${project}/src/timer.js`, "utf8")
    ).includes("Built together");
    await openFile("settings.ts");
    await expect(ui.locator(".problem").first()).toContainText(
      "not assignable",
    );
    await shot("diagnostics", async () => {}, ui.locator(".main"));
    proof.diagnostics = true;
    await input().focus();
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\nsettings.", { delay: 100 });
    await page.waitForTimeout(1100);
    if (!(await ui.locator(".suggest-widget.visible").isVisible()))
      await page.keyboard.press("Control+Space");
    await page.waitForTimeout(600);
    proof.completion = await ui.locator(".suggest-widget.visible").isVisible();
    await shot("completion", async () => {}, ui.locator(".editor-area"));
    await page.keyboard.press("Escape");
    await hit("Close src/settings.ts");
    if (await btn("Discard buffer").isVisible()) await hit("Discard buffer");
    await input().focus();
    await page.keyboard.press("Control+p");
    await takeDialog("palette", async () => {});
    await hit("Search");
    await ui.getByLabel("Search project").fill("formatTime");
    await shot(
      "search",
      async () => {
        await ui
          .locator(".panel-body form")
          .getByRole("button", { name: "Search", exact: true })
          .dispatchEvent("click");
        await expect(ui.locator(".search-results")).toContainText(
          "src/timer.js",
        );
      },
      ui.locator(".sidebar"),
    );
    await hit("Explorer");
    await hit("New file");
    await ui
      .getByRole("textbox", { name: "Create file", exact: true })
      .fill("draft.md");
    await hit("Continue");
    await setText("# Ready to ship\n");
    await page.keyboard.press("Control+s");
    await dismiss();
    await hit("Rename");
    await ui
      .getByRole("textbox", { name: "Rename file", exact: true })
      .fill("release-notes.md");
    await shot(
      "files",
      async () => {
        await hit("Continue");
        await expect(
          ui.getByRole("tab", { name: /release-notes/ }),
        ).toBeVisible();
      },
      ui.locator(".sidebar"),
    );
    await hit("Delete");
    await hit("Move to recovery");
    await toolsPanel();
    await ui
      .getByRole("button", { name: /File recovery Restore/ })
      .dispatchEvent("click");
    await shot("recovery", async () => {}, ui.getByRole("dialog"));
    await hit("Restore");
    await expect(ui.getByText("File restored", { exact: true })).toBeVisible();
    proof.restored = (
      await fs.readFile(`${project}/release-notes.md`, "utf8")
    ).includes("Ready to ship");
    await close();
    await openFile("timer.js");
    await input().focus();
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\n// Compare before you save.");
    await hit("Compare disk");
    await shot("compare", async () => {}, ui.locator(".editor-area"));
    await hit("Use disk text");
    await dismiss();
    await hit("Source control");
    await expect(
      ui.locator(".git-file").filter({ hasText: "src/timer.js" }),
    ).toBeVisible();
    await shot(
      "git",
      async () => {
        await ui
          .locator(".git-file")
          .filter({ hasText: "src/timer.js" })
          .getByRole("button")
          .first()
          .dispatchEvent("click");
        await hit("Stage src/timer.js");
      },
      ui.locator(".workspace"),
    );
    await ui.getByLabel("Commit message").fill("Build Orbit together");
    await hit("Commit staged changes");
    await expect(
      ui.getByText("Git commit completed", { exact: true }),
    ).toBeVisible();
    proof.git = execFileSync("git", ["log", "-1", "--pretty=%s"], {
      cwd: project,
      encoding: "utf8",
    }).trim();
    await dismiss();
    await hit("terminal");
    await ui.locator(".xterm-helper-textarea").focus();
    await page.keyboard.type("export PS1='orbit $ '; clear");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    await shot(
      "terminal",
      async () => {
        await page.keyboard.type("npm test", { delay: 90 });
        await page.keyboard.press("Enter");
        await expect(ui.locator(".xterm-screen")).toContainText("pass 3");
      },
      ui.locator(".bottom-panel"),
      4.2,
    );
    proof.terminal = true;
    await hit("▷ Run");
    await hit("Choose a configured project task");
    await shot("task-config", async () => {}, ui.getByRole("dialog"));
    await ui
      .getByRole("button", { name: /Test Orbit Timer/ })
      .dispatchEvent("click");
    await expect(ui.locator(".run-status").first()).toHaveText("passed");
    await shot("tasks", async () => {}, ui.locator(".bottom-panel"));
    proof.tasks = true;
  }
  if (part === 2) {
    await hit("▷ Run");
    await ui.locator("select[name=mode]").selectOption("isolated");
    await ui
      .getByLabel("Arguments as a JSON array")
      .fill('["--test","tests/timer.test.js"]');
    await shot("isolation-config", async () => {}, ui.getByRole("dialog"));
    await hit("Start task");
    await expect(ui.locator(".run-item").first()).toContainText("isolated");
    await expect(ui.locator(".run-status").first()).toHaveText("passed", {
      timeout: 30000,
    });
    await shot("isolation", async () => {}, ui.locator(".bottom-panel"));
    proof.docker = true;
    await openFile("debug.mjs");
    await toolsPanel();
    await ui
      .getByRole("button", { name: /Node debugger Breakpoints/ })
      .dispatchEvent("click");
    await ui
      .getByLabel("Project-relative JavaScript file")
      .fill("src/debug.mjs");
    await hit("Start debugging");
    await expect(ui.locator(".debug-panel")).toContainText("paused");
    await hit("stepOver");
    await page.waitForTimeout(350);
    await shot(
      "debug",
      async () => {
        await hit("＋ Breakpoint");
        await ui
          .getByRole("textbox", { name: "Breakpoint line", exact: true })
          .fill("4");
        await hit("Continue");
        await hit("stepOver");
        await expect(ui.locator(".debug-panel")).toContainText("paused");
      },
      ui.locator(".bottom-panel"),
    );
    proof.debug = true;
    await hit("Evaluate");
    await ui
      .getByRole("textbox", { name: "Evaluate expression", exact: true })
      .fill("minutes");
    await hit("Continue");
    await expect(ui.locator(".output")).toContainText("1");
    await shot("evaluate", async () => {}, ui.locator(".bottom-panel"));
    await hit("debug");
    await hit("stop");
    await toolsPanel();
    await ui
      .getByRole("button", { name: /Static preview Preview/ })
      .dispatchEvent("click");
    await hit("Open preview");
    await expect(preview.locator("#clock")).toHaveText("1:35");
    await shot(
      "preview",
      async () => {
        await preview
          .getByRole("button", { name: "Start focus", exact: true })
          .dispatchEvent("click");
        await expect(preview.locator("#clock")).toHaveText("1:34");
      },
      ui.locator('iframe[title="Sandboxed project preview"]'),
    );
    proof.preview = true;
    await close();
    await toolsPanel();
    await ui
      .getByRole("button", { name: /API client Send/ })
      .dispatchEvent("click");
    await ui
      .getByLabel("URL", { exact: true })
      .fill(`http://127.0.0.1:${server.address().port}/demo-api`);
    await shot("api-config", async () => {}, ui.getByRole("dialog"));
    await hit("Send request");
    await expect(ui.locator(".output")).toContainText("collaborators");
    await shot("api", async () => {}, ui.locator(".bottom-panel"));
    proof.api = true;
    await toolsPanel();
    await ui
      .getByRole("button", { name: /Database viewer Read/ })
      .dispatchEvent("click");
    await ui
      .getByLabel("Project-relative .sqlite or .db file")
      .fill("orbit.sqlite");
    await hit("Inspect database");
    await ui.locator("select[name=table]").selectOption("sessions");
    await hit("Inspect database");
    await expect(ui.locator(".share-preview")).toContainText("Build together");
    await shot("database", async () => {}, ui.getByRole("dialog"));
    proof.database = true;
    await close();
    await toolsPanel();
    await ui
      .getByRole("button", { name: /Language server Connect/ })
      .dispatchEvent("click");
    await ui.getByLabel("Monaco language ID").fill("python");
    await takeDialog("language", async () => {});
    await hit("Notes and tasks");
    await ui
      .getByLabel("Project notes")
      .fill(
        "Orbit launch\n\nKeep the focus timer small and fast.\nReview with Maya before shipping.",
      );
    await hit("＋ Add task");
    await ui
      .getByRole("textbox", { name: "Add task", exact: true })
      .fill("Ship Orbit Timer");
    await hit("Continue");
    await ui.getByLabel("Status of Ship Orbit Timer").selectOption("doing");
    await shot(
      "notes",
      async () => {
        await hit("Save notebook");
        await expect(
          ui.getByText("Notes and tasks saved", { exact: true }),
        ).toBeVisible();
      },
      ui.locator(".sidebar"),
    );
    proof.notes = true;
    // A private recovery buffer survives destroying and recreating the actual plugin iframe.
    await hit("Explorer");
    await openFile("timer.js");
    await input().focus();
    await page.keyboard.press("Control+End");
    await page.keyboard.type("\n// Private draft — pick this up tomorrow.");
    await page.waitForTimeout(900);
    await page.evaluate(() => {
      window.plugin.stop();
      window.plugin.start();
    });
    await hit("Open WrkCord", page);
    await expect(
      ui.getByText(
        "Recovered your local editor buffers. Reconnect before saving.",
        { exact: true },
      ),
    ).toBeVisible();
    await shot("drafts", async () => {}, ui.locator(".main"));
    proof.draftRecovery = true;
  }
  if (part === 3) {
    await hit("Sessions");
    await hit("Create session");
    await ui.getByLabel("Session name").fill("Orbit launch room");
    await ui.getByLabel("Your display name").fill("You");
    await ui.getByLabel("Relay URL", { exact: true }).fill(remote);
    await ui
      .getByLabel("Relay administrator credential", { exact: true })
      .fill(relay.adminToken);
    await btn("Create session").last().dispatchEvent("click");
    await expect(ui.locator(".session-status")).toContainText("online");
    await dismiss();
    await hit("Invite");
    await ui.locator("select[name=role]").selectOption("editor");
    await shot("roles", async () => {}, ui.getByRole("dialog"));
    await hit("Create invitation");
    const invitation = await ui.getByLabel("Invitation link").inputValue();
    await close();
    guestContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    guest = await guestContext.newPage();
    await guest.goto(invitation);
    await guest.getByLabel("Your display name").fill("Maya");
    await hit("Join session", guest);
    await expect(guest.locator(".session-status")).toContainText("online");
    await expect(ui.getByText("Maya", { exact: true }).first()).toBeVisible();
    await dismiss();
    for (const root of [ui, guest]) {
      await root
        .locator(".file-row")
        .filter({ hasText: "src/timer.js" })
        .dispatchEvent("click");
    }
    await guest.locator(".monaco-editor textarea").focus();
    await guest.keyboard.press("Control+End");
    await shot(
      "collaboration",
      async () => {
        await guest.keyboard.type("\n// Ready for review — Maya", {
          delay: 70,
        });
        await expect(ui.locator(".view-lines")).toContainText(
          "Ready for review",
        );
        await hit("Follow");
        await expect(ui.locator(".follow-banner")).toContainText("Following");
      },
      ui.locator(".workspace"),
      4.8,
    );
    proof.collaboration = true;
    await hit("Stop following");
    await hit("Session");
    await hit("＋ Comment or suggest");
    await ui
      .getByLabel("Comment", { exact: true })
      .fill("Timer looks good. Keep the review next to the code.");
    await hit("Post review");
    await expect(ui.locator(".comment")).toContainText("Timer looks good");
    await shot("review", async () => {}, ui.locator(".review-panel"));
    proof.review = true;
    await hit("Checkpoint");
    await ui
      .getByRole("textbox", { name: "Name checkpoint", exact: true })
      .fill("Ready to ship");
    await hit("Continue");
    await expect(ui.locator(".checkpoint")).toContainText("Ready to ship");
    await shot("checkpoint", async () => {}, ui.locator(".sidebar"));
    proof.checkpoint = true;
    await hit("Create handoff draft");
    await expect(ui.locator(".view-lines")).toContainText("Ready to ship");
    await shot("handoff", async () => {}, ui.locator(".main"));
    proof.handoff = true;
    await hit("Review and apply to local project");
    await takeDialog("apply", async () => {});
    await ui
      .locator(".file-row")
      .filter({ hasText: "src/timer.js" })
      .dispatchEvent("click");
    await hit("↗ Share");
    await ui
      .getByText("Current editor preview · src/timer.js", { exact: true })
      .dispatchEvent("click");
    await ui.getByLabel("Title", { exact: true }).fill("Orbit Timer");
    await ui.getByLabel("Relay URL", { exact: true }).fill(remote);
    await shot(
      "share-options",
      async () => {
        await ui.locator("select[name=kind]").selectOption("snippet");
        await hit("Copy Discord code block");
      },
      ui.getByRole("dialog"),
    );
    proof.codeBlock = (
      await page.evaluate(() => navigator.clipboard.readText())
    ).includes("formatTime");
    await hit("Create link");
    const shareLink = await ui.getByLabel("Share link").inputValue();
    await shot(
      "share-link",
      async () => {
        await hit("Copy link");
      },
      ui.getByRole("dialog"),
    );
    proof.share = true;
    await ui
      .getByText("Links created in this window", { exact: true })
      .dispatchEvent("click");
    await shot("revoke", async () => {}, ui.getByRole("dialog"));
    await hit("Revoke link");
    await expect(ui.getByText("Link revoked", { exact: true })).toBeVisible();
    proof.revoked = true;
    await close();
    await hit("Return to Discord chat");
    await shot("return", async () => {}, null);
  }
  const video = page.video();
  await context.close();
  await video.saveAs(`${out}/part${part}.webm`);
  if (guestContext) await guestContext.close();
  for (const c of clips) c.file = `part${part}.webm`;
  await fs.writeFile(
    `${out}/part${part}.json`,
    JSON.stringify({ width: 1440, height: 900, clips, proof }, null, 2),
  );
  console.log("Verified feature capture:", JSON.stringify(proof));
} catch (error) {
  console.error(error);
  await page.screenshot({ path: `${out}/error.png` }).catch(() => {});
  throw error;
} finally {
  await browser.close();
  await companion.close();
  await relay.close();
  await new Promise((r) => server.close(r));
  await fs.rm(directory, { recursive: true, force: true });
}
