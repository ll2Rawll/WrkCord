import { chromium } from "@playwright/test";
import * as fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { createCompanion } from "../../apps/companion/server.mjs";
import { createRelay } from "../../apps/relay/server.mjs";

const directory = await fs.mkdtemp(path.join(os.tmpdir(), "wrkcord-film-"));
const project = path.join(directory, "orbit-studio");
await fs.mkdir(path.join(project, "src"), { recursive: true });
await fs.mkdir(path.join(project, "tests"));
const source = `/**\n * Orbit Studio · a little room for big ideas.\n * Live presence, shared files, and a place to build together.\n */\n\nexport type Collaborator = {\n  id: string;\n  name: string;\n  role: "editor" | "reviewer";\n};\n\nexport class Workspace {\n  private members = new Map<string, Collaborator>();\n\n  constructor(readonly name: string) {}\n\n  join(person: Collaborator) {\n    this.members.set(person.id, person);\n    return this.presence;\n  }\n\n  get presence() {\n    return [...this.members.values()];\n  }\n}\n\nconst studio = new Workspace("Make something remarkable");\nstudio.join({ id: "you", name: "You", role: "editor" });\n`;
await fs.writeFile(path.join(project, "src", "workspace.ts"), source);
await fs.writeFile(
  path.join(project, "src", "presence.ts"),
  'export const session = { name: "Orbit Studio", connected: true };\n',
);
await fs.writeFile(
  path.join(project, "README.md"),
  "# Orbit Studio\n\nA demonstration project for the WrkCord launch film.\n",
);
await fs.writeFile(
  path.join(project, "package.json"),
  JSON.stringify(
    {
      name: "orbit-studio",
      private: true,
      scripts: { test: "node --test tests/session.test.mjs" },
    },
    null,
    2,
  ),
);
await fs.writeFile(
  path.join(project, "tests", "session.test.mjs"),
  `import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('A shared idea becomes a workspace', () => assert.equal('orbit'.length, 5));\ntest('Everyone has a place in the session', () => assert.equal(new Set(['you','alex']).size, 2));\ntest('Progress is ready to share', () => assert.ok(true));\n`,
);
execFileSync("git", ["init"], { cwd: project, stdio: "ignore" });
execFileSync("git", ["config", "user.name", "WrkCord Demo"], { cwd: project });
execFileSync("git", ["config", "user.email", "demo@example.invalid"], {
  cwd: project,
});
execFileSync("git", ["add", "."], { cwd: project });
execFileSync("git", ["commit", "-m", "Start a shared workspace"], {
  cwd: project,
  stdio: "ignore",
});
const companion = await createCompanion({
  port: 0,
  roots: [project],
  dataDir: path.join(directory, "local"),
});
const relay = await createRelay({
  port: 0,
  dataDir: path.join(directory, "relay"),
});
const local = `http://127.0.0.1:${companion.port}`,
  remote = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  recordVideo: { dir: "media/work/raw", size: { width: 1440, height: 900 } },
  reducedMotion: "reduce",
});
const beforePage = Date.now(),
  page = await context.newPage();
const clips = [];
const time = () => (Date.now() - beforePage) / 1000;
const wait = (ms) => page.waitForTimeout(ms);
async function clip(name, action, minimum = 6) {
  const start = time();
  await action();
  const left = minimum - (time() - start);
  if (left > 0) await wait(left * 1000);
  clips.push({ name, start, duration: time() - start });
  console.log(`Captured ${name}`);
}
async function screenshot(name) {
  await page.screenshot({ path: `website/dist/assets/${name}.png` });
}
try {
  await page.goto(local);
  await page
    .getByRole("button", { name: "Connect companion", exact: true })
    .click();
  await page.getByLabel("Companion URL").fill(local);
  await page
    .getByLabel("One-time pairing code from your terminal")
    .fill(companion.pairingCode);
  await page.getByRole("button", { name: "Pair companion" }).click();
  await page.getByText("Companion connected", { exact: true }).waitFor();
  await page.getByRole("button", { name: "▸ src", exact: true }).click();
  await page
    .getByRole("button", { name: "◇ workspace.ts", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Close welcome.ts", exact: true })
    .click();
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await wait(900);
  await clip("editor", async () => {
    const input = page.locator(".monaco-editor textarea").first();
    await input.focus();
    await page.keyboard.press("Control+End");
    await wait(400);
    await page.keyboard.type("\n// Your next idea starts right here.", {
      delay: 38,
    });
    await page.keyboard.press("Control+s");
    await wait(900);
    await page.getByRole("button", { name: "Dismiss notification" }).click();
    await screenshot("editor");
  });
  await page
    .getByRole("button", { name: "Trust project", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Trust this project", exact: true })
    .click();
  await page.getByRole("button", { name: "Dismiss notification" }).click();
  await page.getByRole("button", { name: "terminal", exact: true }).click();
  await page.locator(".xterm").waitFor();
  await wait(800);
  await clip(
    "terminal",
    async () => {
      await page.locator(".xterm-helper-textarea").focus();
      await page.keyboard.type("npm test", { delay: 150 });
      await page.keyboard.press("Enter");
      await wait(1800);
      await screenshot("terminal");
    },
    6,
  );
  await page
    .getByRole("button", { name: "Source control", exact: true })
    .click();
  await wait(800);
  await clip(
    "git",
    async () => {
      await page
        .getByRole("button", { name: "Stage src/workspace.ts", exact: true })
        .click();
      await page.getByRole("button", { name: "Dismiss notification" }).click();
      await page
        .getByLabel("Commit message")
        .fill("Make room for your next idea");
      await screenshot("git");
      await wait(1000);
      await page.getByRole("button", { name: "Commit staged changes" }).click();
      await wait(1000);
    },
    6,
  );
  await page
    .getByRole("button", { name: "problems", exact: false })
    .first()
    .click();
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page
    .getByRole("button", { name: "Create session", exact: true })
    .click();
  await page.getByLabel("Session name").fill("Orbit Studio");
  await page.getByLabel("Your display name").fill("You");
  await page.getByLabel("Relay URL", { exact: true }).fill(remote);
  await page
    .getByLabel("Relay administrator credential", { exact: true })
    .fill(relay.adminToken);
  const createdPromise = page.waitForResponse(
    (r) => r.url().endsWith("/api/sessions") && r.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Create session", exact: true })
    .last()
    .click();
  const owner = await (await createdPromise).json();
  await page
    .locator(".session-status")
    .getByText(/online/)
    .waitFor()
    .catch(() => {});
  await wait(700);
  const request = async (endpoint, body, token) => {
    const response = await fetch(remote + endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    return response.json();
  };
  const invitation = await request(
    "/api/invite",
    { role: "editor" },
    owner.token,
  );
  const guestContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const guest = await guestContext.newPage();
  await guest.goto(`${remote}/#join=${invitation.code}`);
  await guest.getByLabel("Your display name").fill("Alex");
  const joinedPromise = guest.waitForResponse((r) =>
    r.url().endsWith("/api/join"),
  );
  await guest
    .getByRole("button", { name: "Join session", exact: true })
    .click();
  const guestMember = await (await joinedPromise).json();
  await wait(800);
  await page
    .getByRole("button", { name: "Dismiss notification" })
    .click()
    .catch(() => {});
  await clip(
    "collaboration",
    async () => {
      await guest.locator(".monaco-editor textarea").first().focus();
      await guest.keyboard.press("Control+End");
      await guest.keyboard.type(
        "\n// Built together. Ready for what comes next.",
        { delay: 48 },
      );
      await request(
        "/api/comment",
        {
          fileId: owner.files[0].id,
          line: 30,
          text: "This is the one. Let’s ship it.",
        },
        guestMember.token,
      );
      await wait(1000);
      await screenshot("collaboration");
    },
    7,
  );
  await clip(
    "checkpoint",
    async () => {
      await page
        .getByRole("button", { name: "Checkpoint", exact: true })
        .click();
      await page
        .getByRole("textbox", { name: "Name checkpoint", exact: true })
        .fill("Ready to build");
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await wait(600);
      await page.getByRole("button", { name: "Dismiss notification" }).click();
      await screenshot("checkpoint");
    },
    5,
  );
  await guestContext.close();
  const raw = await page.video().path();
  await context.close();
  for (const c of clips) {
    const target = `media/work/${c.name}.mp4`;
    const result = spawnSync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-ss",
        String(c.start),
        "-i",
        raw,
        "-t",
        String(c.duration),
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "16",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-y",
        target,
      ],
      { stdio: "inherit" },
    );
    if (result.status !== 0) throw new Error(`Failed to extract ${c.name}`);
  }
  await fs.writeFile(
    "media/work/capture.json",
    JSON.stringify({ width: 1440, height: 900, clips }, null, 2),
  );
} finally {
  await browser.close();
  await companion.close();
  await relay.close();
  await fs.rm(directory, { recursive: true, force: true });
}
