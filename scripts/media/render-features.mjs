/** Full feature tour: genuine product recordings, editorial close-ups, and separate portrait composition. */
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chapters, duration } from "./feature-tour.mjs";
const audio = process.argv[2],
  mode = process.argv[3] || "wide",
  portrait = mode.startsWith("vertical"),
  stills = mode.includes("stills");
if (!audio) throw Error("Supply the original soundtrack path.");
const W = portrait ? 1080 : 1920,
  H = portrait ? 1920 : 1080,
  FPS = 30,
  root = "media/work/features";
const data = JSON.parse(await fs.readFile(`${root}/prepared.json`, "utf8")),
  clips = Object.fromEntries(data.clips.map((c) => [c.name, c]));
GlobalFonts.registerFromPath("media/assets/Inter.ttf", "Inter");
GlobalFonts.registerFromPath("media/assets/SpaceGrotesk.ttf", "Space");
const canvas = createCanvas(W, H),
  c = canvas.getContext("2d"),
  cache = new Map();
const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n)),
  ease = (n) => {
    n = clamp(n);
    return n * n * (3 - 2 * n);
  };
const ink = "#f0f1f6",
  muted = "#aaaabd",
  purple = "#bda8ff",
  mint = "#b6d7c2";
function text(s, x, y, size = 30, color = ink, weight = 500, font = "Space") {
  c.font = `${weight} ${size}px ${font}`;
  c.fillStyle = color;
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  c.fillText(s, x, y);
}
function lines(s, x, y, width, size, color = muted, gap = 1.4, font = "Inter") {
  c.font = `400 ${size}px ${font}`;
  let line = "",
    row = 0;
  for (const word of s.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (c.measureText(next).width > width && line) {
      text(line, x, y + row++ * size * gap, size, color, 400, font);
      line = word;
    } else line = next;
  }
  if (line) text(line, x, y + row++ * size * gap, size, color, 400, font);
  return row * size * gap;
}
function rr(x, y, w, h, r = 20) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}
async function get(file) {
  if (!cache.has(file)) {
    cache.set(file, await loadImage(file));
    if (cache.size > 10) cache.delete(cache.keys().next().value);
  }
  return cache.get(file);
}
async function recorded(name, q) {
  const clip = clips[name];
  if (q > 0.83) return get(`${root}/${name}.png`);
  const i = Math.min(
    clip.frames.length - 1,
    Math.floor(clamp(q / 0.83) * Math.max(0, clip.frames.length - 10)),
  );
  return get(`${root}/frames/${name}/${clip.frames[i]}`);
}
function cropFor(name) {
  const custom = {
    launch: { x: 0, y: 0, w: 1440, h: 900 },
    return: { x: 0, y: 0, w: 1440, h: 900 },
    editor: { x: 375, y: 96, w: 1035, h: 520 },
    diagnostics: { x: 375, y: 170, w: 1040, h: 630 },
    completion: { x: 398, y: 170, w: 760, h: 400 },
    files: { x: 140, y: 100, w: 550, h: 610 },
    search: { x: 140, y: 100, w: 560, h: 450 },
    compare: { x: 375, y: 170, w: 1040, h: 460 },
    drafts: { x: 375, y: 170, w: 1000, h: 400 },
    git: { x: 140, y: 100, w: 1000, h: 690 },
    terminal: { x: 375, y: 644, w: 850, h: 215 },
    tasks: { x: 390, y: 640, w: 860, h: 170 },
    isolation: { x: 390, y: 640, w: 860, h: 170 },
    debug: { x: 380, y: 640, w: 1000, h: 195 },
    evaluate: { x: 390, y: 640, w: 700, h: 170 },
    api: { x: 390, y: 640, w: 920, h: 205 },
    notes: { x: 140, y: 125, w: 235, h: 450 },
    collaboration: { x: 140, y: 100, w: 1000, h: 600 },
    checkpoint: { x: 140, y: 462, w: 235, h: 210 },
    review: { x: 1166, y: 255, w: 260, h: 300 },
    handoff: { x: 375, y: 170, w: 750, h: 480 },
  };
  return custom[name] || clips[name].crop;
}
function imagePane(img, src, box, zoom = 1) {
  // Contain the entire selected rectangle at one uniform scale; never distort product UI.
  const k = Math.min(box.w / src.w, box.h / src.h) * zoom,
    w = src.w * k,
    h = src.h * k,
    x = box.x + (box.w - w) / 2,
    y = box.y + (box.h - h) / 2;
  c.save();
  c.shadowColor = "#0009";
  c.shadowBlur = 50;
  c.shadowOffsetY = 24;
  rr(x, y, w, h, 18);
  c.fillStyle = "#151922";
  c.fill();
  c.restore();
  c.save();
  rr(x, y, w, h, 18);
  c.clip();
  c.drawImage(img, src.x * 2, src.y * 2, src.w * 2, src.h * 2, x, y, w, h);
  c.restore();
  rr(x, y, w, h, 18);
  c.strokeStyle = "#c3b5e52b";
  c.lineWidth = 1.5;
  c.stroke();
  return { x, y, w, h };
}
function product(img, name, crop, box, q) {
  const zoom = 1 + 0.016 * ease(q);
  if (name === "diagnostics") {
    imagePane(
      img,
      { x: 420, y: 177, w: 760, h: 190 },
      { x: box.x, y: box.y + 50, w: box.w, h: box.h * 0.48 },
      zoom,
    );
    imagePane(
      img,
      { x: 375, y: 644, w: 800, h: 95 },
      { x: box.x, y: box.y + box.h * 0.65, w: box.w, h: box.h * 0.24 },
      zoom,
    );
  } else if (name === "git" && !portrait) {
    imagePane(
      img,
      { x: 140, y: 105, w: 235, h: 510 },
      { x: box.x, y: box.y, w: 400, h: box.h },
      zoom,
    );
    imagePane(
      img,
      { x: 398, y: 170, w: 580, h: 290 },
      { x: box.x + 445, y: box.y + 110, w: 720, h: 400 },
      zoom,
    );
    text("Verified commit", box.x + 465, box.y + 570, 22, mint, 500, "Inter");
    text(
      "Build Orbit together",
      box.x + 465,
      box.y + 610,
      28,
      ink,
      500,
      "Space",
    );
  } else imagePane(img, crop, box, zoom);
}
function background(t) {
  c.fillStyle = "#090a10";
  c.fillRect(0, 0, W, H);
  const g = c.createRadialGradient(
    W * 0.8,
    H * 0.6,
    0,
    W * 0.8,
    H * 0.6,
    W * 0.8,
  );
  g.addColorStop(0, "#29243d");
  g.addColorStop(0.5, "#141721");
  g.addColorStop(1, "#090a10");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  const glow = c.createRadialGradient(
    W * 0.2,
    H * 0.9,
    0,
    W * 0.2,
    H * 0.9,
    H * 0.6,
  );
  glow.addColorStop(0, "#17332955");
  glow.addColorStop(1, "#0000");
  c.fillStyle = glow;
  c.fillRect(0, 0, W, H);
}
async function draw(t) {
  background(t);
  const ch = chapters.find((s) => t >= s.at && t < s.end) || chapters.at(-1),
    index = chapters.indexOf(ch),
    p = clamp((t - ch.at) / (ch.end - ch.at));
  const n = Math.min(ch.clips.length - 1, Math.floor(p * ch.clips.length)),
    q = clamp(p * ch.clips.length - n),
    name = ch.clips[n],
    img = await recorded(name, q),
    crop = cropFor(name);
  // A brief fade at chapter boundaries gives the eye a reset without hiding the feature.
  const fade = ease(Math.min((t - ch.at) / 0.22, (ch.end - t) / 0.18));
  c.globalAlpha = fade;
  const x = portrait ? 64 : 96,
    top = portrait ? 110 : 78;
  text("WRKCORD", x, top, portrait ? 27 : 22, purple, 600, "Inter");
  text(
    "FEATURE TOUR",
    portrait ? 708 : 1590,
    top,
    portrait ? 22 : 18,
    muted,
    500,
    "Inter",
  );
  if (portrait) {
    ch.title
      .split("\n")
      .forEach((s, i) =>
        text(s, 64, 230 + i * 75, ch.id === "finish" ? 100 : 65),
      );
    lines(ch.subtitle, 66, 402, 940, 29, muted, 1.38);
    const box = { x: 54, y: 540, w: 972, h: 850 };
    product(img, name, crop, box, q);
    let y = 1470;
    for (const f of ch.features) {
      text("•", 68, y, 26, purple);
      y += lines(f, 102, y, 880, 27, ink, 1.35) + 18;
    }
    text(
      "Live plugin · Discord UI recreation",
      64,
      1800,
      22,
      muted,
      400,
      "Inter",
    );
  } else {
    ch.title
      .split("\n")
      .forEach((s, i) =>
        text(s, 96, 230 + i * 72, ch.id === "finish" ? 92 : 59),
      );
    lines(ch.subtitle, 98, 405, 480, 27, muted, 1.45);
    let y = 560;
    for (const f of ch.features) {
      text("•", 98, y, 24, purple);
      y += lines(f, 128, y, 440, 23, ink, 1.4) + 23;
    }
    product(img, name, crop, { x: 656, y: 208, w: 1166, h: 690 }, q);
    text(
      "Live plugin · Discord UI recreation",
      96,
      982,
      19,
      muted,
      400,
      "Inter",
    );
  }
  c.globalAlpha = 1;
  const py = portrait ? 1853 : 1043,
    px = portrait ? 64 : 96,
    pw = W - px * 2;
  c.fillStyle = "#ffffff14";
  c.fillRect(px, py, pw, 3);
  c.fillStyle = purple;
  c.fillRect(px, py, (pw * t) / duration, 3);
  text(
    `${String(index + 1).padStart(2, "0")} / ${chapters.length}`,
    px,
    py - 20,
    portrait ? 20 : 16,
    muted,
    400,
    "Inter",
  );
  const stamp =
    ch.id === "finish"
      ? "ll2rawll.github.io/WrkCord"
      : "Implemented alpha · edited demonstration";
  c.font = `400 ${portrait ? 20 : 16}px Inter`;
  const sw = c.measureText(stamp).width;
  text(stamp, W - px - sw, py - 20, portrait ? 20 : 16, muted, 400, "Inter");
}
await fs.mkdir(`${root}/review`, { recursive: true });
if (stills) {
  for (const ch of chapters) {
    for (let i = 0; i < ch.clips.length; i++) {
      const t = ch.at + ((i + 0.72) * (ch.end - ch.at)) / ch.clips.length;
      await draw(t);
      await fs.writeFile(
        `${root}/review/${portrait ? "vertical" : "wide"}-${ch.id}-${i}.jpg`,
        canvas.toBuffer("image/jpeg"),
      );
    }
  }
  if (!portrait) {
    await draw(5.3);
    await fs.writeFile(
      "website/dist/assets/feature-tour-v5-poster.webp",
      canvas.toBuffer("image/webp"),
    );
  }
  console.log("Review stills ready");
} else {
  const output = `website/dist/assets/wrkcord-features-v5${portrait ? "-vertical" : ""}.mp4`;
  const af =
    "[1:a]atrim=0:30,asetpts=PTS-STARTPTS,asplit=4[a0][a1][a2][a3];[a0][a1]acrossfade=d=0.75:c1=tri:c2=tri[b0];[b0][a2]acrossfade=d=0.75:c1=tri:c2=tri[b1];[b1][a3]acrossfade=d=0.75:c1=tri:c2=tri,atrim=0:90,afade=t=out:st=87.5:d=2.5[a]";
  const ff = spawn(
    "ffmpeg",
    [
      "-y",
      "-v",
      "error",
      "-f",
      "image2pipe",
      "-vcodec",
      "mjpeg",
      "-framerate",
      String(FPS),
      "-i",
      "pipe:0",
      "-i",
      audio,
      "-filter_complex",
      af,
      "-map",
      "0:v",
      "-map",
      "[a]",
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-threads",
      "4",
      "-c:a",
      "aac",
      "-b:a",
      "256k",
      "-t",
      String(duration),
      "-movflags",
      "+faststart",
      output,
    ],
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  const finished = once(ff, "close");
  let failed;
  ff.stdin.on("error", (e) => (failed = e));
  for (let frame = 0; frame < FPS * duration; frame++) {
    if (failed) throw failed;
    await draw(frame / FPS);
    if (!ff.stdin.write(canvas.toBuffer("image/jpeg")))
      await once(ff.stdin, "drain");
    if (frame % (FPS * 10) === 0) console.log(`${frame / FPS}s rendered`);
  }
  ff.stdin.end();
  const [code] = await finished;
  if (code !== 0) throw Error(`FFmpeg exited ${code}`);
  console.log(output);
}
