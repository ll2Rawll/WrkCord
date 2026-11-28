/** WrkCord launch film. All screen imagery comes from the running app capture. */
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
GlobalFonts.registerFromPath("media/assets/SpaceGrotesk.ttf", "Space");
GlobalFonts.registerFromPath("media/assets/Inter.ttf", "Inter");
const audio = process.argv[2];
if (!audio)
  throw new Error(
    "Usage: node scripts/media/render.mjs /absolute/path/to/audio",
  );
const mode = process.argv[3] || "wide",
  vertical = mode.startsWith("vertical");
const W = vertical ? 1080 : 1920,
  H = vertical ? 1920 : 1080,
  FPS = 30;
const canvas = createCanvas(W, H),
  ctx = canvas.getContext("2d");
const analysis = JSON.parse(
  await fs.readFile("media/work/audio-analysis.json", "utf8"),
);
const footage = {};
for (const name of ["editor", "terminal", "git", "collaboration", "checkpoint"])
  footage[name] = (await fs.readdir(`media/work/frames/${name}`))
    .filter((x) => x.endsWith(".jpg"))
    .sort();
const cache = new Map();
async function frame(name, t) {
  const index = Math.min(
    footage[name].length - 1,
    Math.max(0, Math.floor(t * 30)),
  );
  const file = `media/work/frames/${name}/${footage[name][index]}`;
  if (!cache.has(file)) {
    cache.set(file, await loadImage(file));
    if (cache.size > 8) cache.delete(cache.keys().next().value);
  }
  return cache.get(file);
}
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
const purple = "#baa4ff",
  white = "#f1eef8",
  muted = "#9c92af";
function rect(x, y, w, h, r = 18, fill) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
}
function text(
  value,
  x,
  y,
  size = 30,
  color = white,
  weight = 500,
  align = "left",
  family = "Space",
) {
  ctx.font = `${weight} ${size}px "${family}"`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(value, x, y);
}
function tracked(value, x, y, size = 14, color = muted, spacing = 3) {
  ctx.font = `500 ${size}px Inter`;
  ctx.fillStyle = color;
  ctx.textAlign = "left";
  let pos = x;
  for (const c of value) {
    ctx.fillText(c, pos, y);
    pos += ctx.measureText(c).width + spacing;
  }
}
function mark(x, y, size, color = purple) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 100, size / 100);
  ctx.strokeStyle = color;
  ctx.lineWidth = 9;
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";
  ctx.beginPath();
  ctx.moveTo(12, 24);
  ctx.lineTo(28, 77);
  ctx.lineTo(50, 37);
  ctx.lineTo(72, 77);
  ctx.lineTo(88, 24);
  ctx.stroke();
  ctx.restore();
}
function background(t) {
  ctx.fillStyle = "#09090f";
  ctx.fillRect(0, 0, W, H);
  const pulse = clamp(
    (analysis.rms[Math.min(899, Math.floor(t * 30))] || 0.1) * 3,
  );
  const g = ctx.createRadialGradient(
    W * (0.65 + Math.sin(t * 0.15) * 0.12),
    H * 0.52,
    0,
    W * 0.55,
    H * 0.55,
    W * 0.7,
  );
  g.addColorStop(0, `rgba(103,70,173,${0.12 + pulse * 0.12})`);
  g.addColorStop(0.5, "rgba(69,44,117,.08)");
  g.addColorStop(1, "rgba(9,9,15,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#bda6f505";
  ctx.lineWidth = 1;
  for (let x = -100; x < W + 100; x += 100) {
    ctx.beginPath();
    ctx.moveTo(x + ((t * 2) % 100), 0);
    ctx.lineTo(x + ((t * 2) % 100), H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 100) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (let i = 0; i < 55; i++) {
    const x = (i * 619.71 + t * (i % 2 ? 3 : -2) + W * 3) % W,
      y = (i * 337.91 + t * 0.7) % H;
    ctx.fillStyle = `rgba(211,194,255,${0.035 + (0.05 * (Math.sin(i + t * 0.3) + 1)) / 2})`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }
}
function brand(t) {
  mark(64, 53, 32);
  text("WrkCord", 108, 80, 25, white, 600);
  tracked("DESKTOP ALPHA", vertical ? W - 260 : W - 285, 77, 12, "#8d809f", 2);
  ctx.strokeStyle = "#ffffff12";
  ctx.beginPath();
  ctx.moveTo(64, 110);
  ctx.lineTo(W - 64, 110);
  ctx.stroke();
  const bands = analysis.bands[Math.min(899, Math.floor(t * 30))] || [];
  const start = W - 218;
  bands.slice(0, 24).forEach((b, i) => {
    ctx.fillStyle = "#b9a0ee66";
    const h = clamp(Math.log1p(b) / 5) * 28 + 2;
    ctx.fillRect(start + i * 6, H - 64 - h, 2, h);
  });
  tracked("YOUR SERVER. YOUR STUDIO.", 64, H - 63, 11, "#766983", 2);
}
function screen(img, x, y, w, opts = {}) {
  const chrome = opts.chrome === false ? 0 : (35 * w) / 1440,
    h = (w * 900) / 1440 + chrome;
  ctx.save();
  ctx.shadowColor = "#000000b0";
  ctx.shadowBlur = 70;
  ctx.shadowOffsetY = 35;
  rect(x, y, w, h, 14, "#171922");
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.save();
  rect(x, y, w, h, 14);
  ctx.clip();
  if (chrome) {
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, "#2a2337");
    g.addColorStop(1, "#171820");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, chrome);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.fillStyle = ["#8e739f", "#786c86", "#625772"][i];
      ctx.arc(
        x + ((19 + i * 14) * w) / 1440,
        y + chrome / 2,
        (3 * w) / 1440,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    text(
      "WRKCORD  /  ORBIT STUDIO",
      x + w / 2,
      y + chrome * 0.68,
      (9 * w) / 1440,
      "#b6a3cf",
      500,
      "center",
      "Inter",
    );
  }
  ctx.drawImage(img, x, y + chrome, w, h - chrome);
  ctx.restore();
  rect(x, y, w, h, 14);
  ctx.strokeStyle = "#c7adff45";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  return h;
}
function caption(label, detail, x, y, width = 370) {
  rect(x, y, width, 76, 10, "#191321e8");
  ctx.strokeStyle = "#c5a8ff35";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#bba5f5";
  ctx.beginPath();
  ctx.arc(x + 25, y + 27, 4, 0, Math.PI * 2);
  ctx.fill();
  text(label, x + 43, y + 34, 20, "#e3d6fb");
  text(detail, x + 43, y + 57, 12, muted, 400, "left", "Inter");
}
function rings(t) {
  ctx.save();
  ctx.translate(W * 0.5, H * 0.43);
  ctx.rotate(-0.25 + t * 0.03);
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.strokeStyle = `rgba(175,140,242,${0.1 - i * 0.014})`;
    ctx.lineWidth = 1;
    ctx.ellipse(
      0,
      0,
      (vertical ? 350 : 560) + i * 90,
      160 + i * 85,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
  ctx.restore();
}
const scenes = [
  {
    start: 3.93,
    end: 9.03,
    name: "editor",
    number: "01",
    kicker: "THINK IT. WRITE IT.",
    title: ["A real editor.", "Right here."],
    sub: ["Your files. Your shortcuts.", "Room for your next idea."],
    label: "Monaco, in your element",
    detail: "Completion · Formatting · Recovery",
  },
  {
    start: 9.03,
    end: 13.8,
    name: "terminal",
    number: "02",
    kicker: "TURN IDEAS INTO MOMENTUM.",
    title: ["Make it run."],
    sub: ["A private terminal.", "The tools you already use."],
    label: "Real tools. Real progress.",
    detail: "Local terminal · Git · Node debugging",
  },
  {
    start: 13.8,
    end: 19.2,
    name: "collaboration",
    number: "03",
    kicker: "GOOD IDEAS NEED COMPANY.",
    title: ["Build", "together."],
    sub: ["Same file. Same moment.", "Everyone has a place."],
    label: "You + Alex",
    detail: "Live session · Cursors · Review",
  },
  {
    start: 19.2,
    end: 24.43,
    name: "checkpoint",
    number: "04",
    kicker: "KEEP THE MOMENTUM.",
    title: ["A moment", "worth saving."],
    sub: ["Name the checkpoint.", "Keep the conversation going."],
    label: "Ready to build",
    detail: "Named checkpoints · Shared progress",
  },
];
async function draw(t, poster = false) {
  background(t);
  const out = t > 29.7 ? 1 - clamp((t - 29.7) / 0.3) : 1;
  ctx.save();
  ctx.globalAlpha = out;
  if (poster) {
    rings(2);
    mark(W / 2 - 70, 128, 140);
    text("WrkCord", W / 2, 380, 142, white, 500, "center");
    text(
      "Your workspace. Inside Discord.",
      W / 2,
      445,
      34,
      muted,
      400,
      "center",
    );
    const img = await frame("editor", 4);
    ctx.globalAlpha = 0.35;
    screen(img, 120, 610, 1680);
    ctx.restore();
    return;
  }
  if (t < 3.93) {
    rings(t);
    const a = ease(t / 0.9);
    ctx.globalAlpha = a;
    const yy = (1 - a) * 45;
    mark(
      W / 2 - (vertical ? 65 : 46),
      (vertical ? 430 : 215) + yy,
      vertical ? 130 : 92,
    );
    tracked(
      "YOUR NEXT IDEA",
      vertical ? 315 : 745,
      (vertical ? 700 : 420) + yy,
      vertical ? 23 : 19,
      purple,
      4,
    );
    if (vertical) {
      text("Already", W / 2, 865 + yy, 127, white, 500, "center");
      text("has a home.", W / 2, 1015 + yy, 127, white, 500, "center");
      text("Meet WrkCord.", W / 2, 1135 + yy, 33, muted, 400, "center");
    } else {
      text("Already has a home.", W / 2, 570 + yy, 126, white, 500, "center");
      text("Meet WrkCord.", W / 2, 659 + yy, 29, muted, 400, "center");
    }
    const line = ease((t - 0.5) / 2);
    ctx.fillStyle = "#bba4ff";
    ctx.fillRect(W / 2 - 55, vertical ? 1260 : 760, 110 * line, 2);
  } else if (t < 24.43) {
    const s = scenes.find((s) => t >= s.start && t < s.end),
      local = t - s.start,
      p = local / (s.end - s.start),
      a = ease(local / 0.7);
    const image = await frame(
      s.name,
      local * (s.name === "checkpoint" ? 0.95 : 1),
    );
    ctx.globalAlpha = a;
    let titleY = vertical ? 330 : 290;
    tracked(
      `${s.number} / ${s.kicker}`,
      vertical ? 64 : 100,
      vertical ? 210 : 183,
      vertical ? 16 : 13,
      purple,
      2.5,
    );
    s.title.forEach((l, i) =>
      text(
        l,
        vertical ? 64 : 100,
        titleY + i * (vertical ? 114 : 96) + (1 - a) * 32,
        vertical ? 106 : 80,
        white,
        500,
      ),
    );
    if (vertical) {
      s.sub.forEach((l, i) =>
        text(
          l,
          64,
          titleY + s.title.length * 114 + 38 + i * 36,
          25,
          muted,
          400,
          "left",
          "Inter",
        ),
      );
      const sy = s.title.length === 1 ? 650 : 770;
      const sw = 1410 + p * 65;
      let sx = s.name === "collaboration" ? -375 : 64 - p * 65;
      if (s.name === "checkpoint") sx = 45 - p * 60;
      screen(image, sx, sy + (1 - a) * 100, sw);
      caption(s.label, s.detail, 64, 1620, 660);
    } else {
      s.sub.forEach((l, i) =>
        text(l, 104, 535 + i * 40, 25, muted, 400, "left", "Inter"),
      );
      const sw = 1330 + p * 80,
        sx = s.name === "collaboration" ? 650 - p * 90 : 690 - p * 60;
      screen(image, sx, 240 + (1 - a) * 95 - p * 15, sw);
      caption(s.label, s.detail, 104, 730, 395);
    }
  } else if (t < 27.1) {
    const p = (t - 24.43) / 2.67;
    const shot = p < 0.33 ? "editor" : p < 0.67 ? "terminal" : "collaboration";
    const im = await frame(shot, 3.5 + p);
    ctx.globalAlpha = ease(p * 8);
    tracked(
      "ONE PLACE TO MAKE IT HAPPEN",
      vertical ? 64 : 100,
      vertical ? 235 : 190,
      16,
      purple,
      3,
    );
    if (vertical) {
      text("Code.", 64, 425, 140);
      text("Run.", 64, 585, 140);
      text("Collaborate.", 64, 745, 131, purple);
      screen(im, 64, 900, 1360);
    } else {
      text("Code. Run. Collaborate.", W / 2, 335, 105, white, 500, "center");
      screen(im, 220 - p * 35, 430, 1480 + p * 70);
    }
  } else {
    const local = t - 27.1,
      a = ease(local / 0.65);
    rings(t);
    ctx.globalAlpha = a * out;
    const size = vertical ? 160 : 112;
    mark(W / 2 - size / 2, (vertical ? 480 : 220) + (1 - a) * 40, size);
    text(
      "WrkCord",
      W / 2,
      (vertical ? 850 : 535) + (1 - a) * 30,
      vertical ? 178 : 169,
      white,
      500,
      "center",
    );
    text(
      "Your workspace. Inside Discord.",
      W / 2,
      vertical ? 955 : 625,
      vertical ? 36 : 35,
      purple,
      400,
      "center",
    );
    rect(W / 2 - 215, vertical ? 1090 : 740, 430, 64, 32, "#c2adf5");
    text(
      "ll2Rawll.github.io/WrkCord",
      W / 2,
      vertical ? 1132 : 782,
      23,
      "#1a1128",
      500,
      "center",
    );
    tracked(
      "OPEN SOURCE  /  BETTERDISCORD ALPHA",
      vertical ? 260 : 680,
      vertical ? 1230 : 870,
      12,
      muted,
      2,
    );
  }
  ctx.restore();
  brand(t);
  // A brief dimmed cut on the musical accents keeps transitions restrained.
  const bounds = [3.93, 9.03, 13.8, 19.2, 24.43, 27.1];
  const nearest = Math.min(...bounds.map((b) => Math.abs(t - b)));
  if (nearest < 0.1) {
    ctx.fillStyle = `rgba(7,5,13,${(1 - nearest / 0.1) * 0.5})`;
    ctx.fillRect(0, 0, W, H);
  }
}
if (mode.endsWith("stills")) {
  for (const t of [1.8, 6.2, 11.4, 16.5, 22.2, 25.6, 28.7]) {
    await draw(t);
    await fs.writeFile(
      `media/work/${vertical ? "vertical-" : ""}frame-${t}.jpg`,
      await canvas.encode("jpeg", 90),
    );
  }
  if (vertical) process.exit(0);
  await draw(2, true);
  await fs.writeFile(
    "website/dist/assets/trailer-poster.webp",
    await canvas.encode("webp", 92),
  );
  const social = createCanvas(1200, 630);
  social.getContext("2d").drawImage(canvas, 0, 0, 1200, 675);
  await fs.writeFile(
    "website/dist/assets/social.png",
    await social.encode("png"),
  );
  process.exit(0);
}
const target = vertical
  ? "release/WrkCord-Trailer-Vertical.mp4"
  : "website/dist/assets/wrkcord-trailer.mp4";
await fs.mkdir("release", { recursive: true });
const encoder = spawn(
  "ffmpeg",
  [
    "-hide_banner",
    "-loglevel",
    "warning",
    "-y",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    `${W}x${H}`,
    "-r",
    String(FPS),
    "-i",
    "pipe:0",
    "-i",
    audio,
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-t",
    "30",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "256k",
    "-af",
    "atrim=start=0:end=30,asetpts=PTS-STARTPTS",
    "-movflags",
    "+faststart",
    target,
  ],
  { stdio: ["pipe", "inherit", "inherit"] },
);
encoder.stdin.on("error", (e) => {
  if (e.code !== "EPIPE") throw e;
});
const completed = once(encoder, "exit");
for (let i = 0; i < 900; i++) {
  await draw(i / FPS);
  const data = Buffer.from(ctx.getImageData(0, 0, W, H).data.buffer);
  if (!encoder.stdin.write(data)) await once(encoder.stdin, "drain");
  if (i % 150 === 0) console.log(`${mode}: ${i / 30}s / 30s`);
}
encoder.stdin.end();
const [code] = await completed;
if (code !== 0) throw new Error(`Encoder failed: ${code}`);
console.log(`Rendered ${target}`);
