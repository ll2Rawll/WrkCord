import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { chapters } from "./feature-tour.mjs";
const root = "media/work/features",
  parts = await Promise.all(
    [1, 2, 3].map(async (n) =>
      JSON.parse(await fs.readFile(`${root}/part${n}.json`, "utf8")),
    ),
  );
const data = {
  width: 1440,
  height: 900,
  clips: parts.flatMap((p) => p.clips),
  proof: Object.assign({}, ...parts.map((p) => p.proof)),
};
await fs.writeFile(`${root}/capture.json`, JSON.stringify(data, null, 2));
for (const key of [
  "actualPlugin",
  "savedEdit",
  "restored",
  "terminal",
  "tasks",
  "docker",
  "debug",
  "preview",
  "api",
  "database",
  "notes",
  "draftRecovery",
  "collaboration",
  "review",
  "checkpoint",
  "handoff",
  "codeBlock",
  "share",
  "revoked",
])
  assert.ok(data.proof[key], key);
assert.equal(data.proof.externalMessagesSent, 0);
const used = new Set(chapters.flatMap((x) => x.clips));
for (const clip of data.clips.filter((x) => used.has(x.name))) {
  const dir = `${root}/frames/${clip.name}`;
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  execFileSync("ffmpeg", [
    "-y",
    "-v",
    "error",
    "-ss",
    String(clip.start + 0.35),
    "-i",
    `${root}/${clip.file}`,
    "-t",
    String(Math.max(0.8, clip.duration - 0.8)),
    "-vf",
    "fps=25",
    "-q:v",
    "2",
    `${dir}/%04d.jpg`,
  ]);
  clip.frames = (await fs.readdir(dir))
    .filter((x) => x.endsWith(".jpg"))
    .sort();
  assert.ok(clip.frames.length > 10, clip.name);
  console.log(`Prepared ${clip.name}: ${clip.frames.length}`);
}
await fs.writeFile(`${root}/prepared.json`, JSON.stringify(data, null, 2));
