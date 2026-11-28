import fs from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createCanvas, loadImage } from "@napi-rs/canvas";
await fs.mkdir("media/work/frames", { recursive: true });
for (const name of [
  "editor",
  "terminal",
  "git",
  "collaboration",
  "checkpoint",
]) {
  const dir = `media/work/frames/${name}`;
  await fs.mkdir(dir, { recursive: true });
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-i",
    `media/work/${name}.mp4`,
    "-vf",
    "fps=30",
    "-q:v",
    "2",
    "-y",
    `${dir}/%04d.jpg`,
  ]);
  const image = await loadImage(`website/dist/assets/${name}.png`);
  const canvas = createCanvas(image.width, image.height);
  canvas.getContext("2d").drawImage(image, 0, 0);
  await fs.writeFile(
    `website/dist/assets/${name}.webp`,
    await canvas.encode("webp", 88),
  );
}
for (const name of ["SpaceGrotesk", "Inter"])
  await fs.copyFile(
    `media/assets/${name}-LICENSE.txt`,
    `website/dist/assets/${name}-LICENSE.txt`,
  );

const audio = process.argv[2];
if (!audio)
  throw new Error(
    "Supply the original audio path to analyze its first 30 seconds.",
  );
const pcm = execFileSync(
  "ffmpeg",
  [
    "-v",
    "error",
    "-i",
    audio,
    "-t",
    "30",
    "-ac",
    "1",
    "-ar",
    "48000",
    "-f",
    "s16le",
    "pipe:1",
  ],
  { maxBuffer: 8 * 1024 * 1024 },
);
if (pcm.length < 30 * 48000 * 2)
  throw new Error("The soundtrack must contain at least 30 seconds.");
const rms = [],
  bands = [];
for (let frame = 0; frame < 900; frame++) {
  const values = Array.from(
    { length: 1600 },
    (_, i) => pcm.readInt16LE((frame * 1600 + i) * 2) / 32768,
  );
  rms.push(
    Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length),
  );
  bands.push(
    Array.from({ length: 24 }, (_, bin) => {
      const frequency = 60 * Math.pow(16000 / 60, bin / 23),
        coefficient = 2 * Math.cos((2 * Math.PI * frequency) / 48000);
      let last = 0,
        before = 0;
      for (let i = 0; i < values.length; i++) {
        const current =
          values[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 1599)) +
          coefficient * last -
          before;
        before = last;
        last = current;
      }
      return Math.sqrt(
        Math.max(
          0,
          last * last + before * before - coefficient * last * before,
        ),
      );
    }),
  );
}
await fs.writeFile(
  "media/work/audio-analysis.json",
  JSON.stringify({ fps: 30, duration: 30, rms, bands }),
);
