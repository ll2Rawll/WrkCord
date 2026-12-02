/** Decode the verified host/guest recordings without changing their proportions. */
import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const root = "media/work/workflow",
  data = JSON.parse(await fs.readFile(`${root}/capture.json`, "utf8"));
const p = data.proof;
assert.ok(
  p.actualPlugin &&
    p.savedEdit &&
    p.previewRuns &&
    p.projectLinkCopied &&
    p.artifactOpened &&
    p.sharedProjectTestsPass &&
    p.pastedIntoLocalStage,
);
assert.equal(p.previewBefore, "2:35");
assert.equal(p.previewAfter, "1:35");
assert.equal(p.tests.after, 0);
assert.equal(p.sharedFileCount, 4);
assert.equal(p.externalMessagesSent, 0);
for (const clip of data.clips) {
  clip.frames = {};
  for (const actor of clip.actors) {
    const a = data.actors[actor],
      dir = `${root}/frames/${clip.name}-${actor}`;
    await fs.rm(dir, { recursive: true, force: true });
    await fs.mkdir(dir, { recursive: true });
    execFileSync(
      "ffmpeg",
      [
        "-y",
        "-v",
        "error",
        "-ss",
        String(clip.start - a.offset),
        "-i",
        `${root}/${a.file}`,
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
    clip.frames[actor] = (await fs.readdir(dir))
      .filter((f) => f.endsWith(".jpg"))
      .sort();
    assert.ok(clip.frames[actor].length >= 30);
    console.log(`${clip.name}/${actor}: ${clip.frames[actor].length} frames`);
  }
}
await fs.writeFile(`${root}/prepared.json`, JSON.stringify(data, null, 2));
