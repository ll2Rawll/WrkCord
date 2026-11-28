/** Validate timestamped, high-density browser footage before rendering. */
import fs from "node:fs/promises";
import { loadImage } from "@napi-rs/canvas";
const root = "media/work/demo";
const capture = JSON.parse(await fs.readFile(`${root}/capture.json`, "utf8"));
let count = 0;
for (const clip of capture.clips)
  for (const actor of clip.actors) {
    const frames = clip.frames[actor];
    if (frames.length < 3)
      throw new Error(`Insufficient footage: ${clip.name}/${actor}`);
    let previous = -1;
    for (const frame of frames) {
      if (frame.t < previous)
        throw new Error("Capture timestamps are not monotonic.");
      previous = frame.t;
      await fs.access(`${root}/frames/${clip.name}-${actor}/${frame.file}`);
      count++;
    }
    const image = await loadImage(
      `${root}/frames/${clip.name}-${actor}/${frames[0].file}`,
    );
    if (
      image.width !== capture.width * capture.deviceScaleFactor ||
      image.height !== capture.height * capture.deviceScaleFactor
    )
      throw new Error(
        "Capture dimensions do not match the production metadata.",
      );
  }
if (
  !capture.proof.savedEdit ||
  capture.proof.tests.after !== 0 ||
  !capture.proof.codeBlockCopied ||
  !capture.proof.artifactOpened
)
  throw new Error("The demonstrated workflow was not verified.");
console.log(
  `Validated ${count} timestamped frames at ${capture.width * capture.deviceScaleFactor} × ${capture.height * capture.deviceScaleFactor}, and the demonstrated results.`,
);
