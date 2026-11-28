/** Decode continuously captured product video for frame-accurate composition. */
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const root = "media/work/film";
const capture = JSON.parse(await fs.readFile(`${root}/capture.json`, "utf8"));
assert.ok(
  capture.proof.actualPlugin &&
    capture.proof.savedEdit &&
    capture.proof.codeBlockCopied &&
    capture.proof.pastedIntoLocalStage,
);
assert.equal(capture.proof.tests.after, 0);
assert.equal(capture.proof.externalMessagesSent, 0);
assert.ok(
  capture.proof.collaboration
    .replaceAll("\u00a0", " ")
    .includes("TEAM_LIMIT = 8"),
);
for (const clip of capture.clips) {
  const dir = `${root}/frames/${clip.name}`;
  await fs.mkdir(dir, { recursive: true });
  // Playwright's first screencast frame can precede newPage's completion by a few ms.
  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-v",
      "error",
      "-ss",
      String(clip.start),
      "-i",
      `${root}/source.webm`,
      "-t",
      String(clip.duration),
      "-vf",
      "fps=30",
      "-q:v",
      "2",
      `${dir}/%04d.jpg`,
    ],
    { stdio: "inherit" },
  );
  clip.frames = (await fs.readdir(dir))
    .filter((f) => f.endsWith(".jpg"))
    .sort();
  assert.ok(clip.frames.length >= 30, clip.name);
  console.log(`Prepared ${clip.name}: ${clip.frames.length} frames`);
}
await fs.writeFile(`${root}/prepared.json`, JSON.stringify(capture, null, 2));
