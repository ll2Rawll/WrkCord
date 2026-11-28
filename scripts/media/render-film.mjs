/** A restrained 30-second film, using continuous footage of the real plugin.
 * Discord surroundings are a local illustration, identified on every product shot.
 */
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
const audio = process.argv[2],
  mode = process.argv[3] || "wide",
  vertical = mode.startsWith("vertical"),
  stills = mode.includes("stills");
if (!audio) throw Error("Pass the original soundtrack path.");
const W = vertical ? 1080 : 1920,
  H = vertical ? 1920 : 1080,
  FPS = 60,
  root = "media/work/film";
GlobalFonts.registerFromPath("media/assets/Inter.ttf", "Inter");
GlobalFonts.registerFromPath("media/assets/SpaceGrotesk.ttf", "Space");
const canvas = createCanvas(W, H),
  c = canvas.getContext("2d");
const data = JSON.parse(await fs.readFile(`${root}/prepared.json`, "utf8")),
  clips = Object.fromEntries(data.clips.map((s) => [s.name, s]));
const cache = new Map(),
  shadows = new Map();
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  mix = (a, b, p) => a + (b - a) * p,
  smooth = (v) => {
    v = clamp(v);
    return v * v * v * (v * (v * 6 - 15) + 10);
  };
const shots = [
  { name: "open", a: 0, b: 5.6 },
  { name: "edit", a: 5.6, b: 10.4 },
  { name: "test", a: 10.4, b: 13.2 },
  { name: "join", a: 13.2, b: 15.6 },
  { name: "together", a: 15.6, b: 20.9 },
  { name: "share", a: 20.9, b: 22.8 },
  { name: "return", a: 22.8, b: 25.9 },
  { name: "chat", a: 25.9, b: 27.3 },
];
async function frame(name, t) {
  const clip = clips[name],
    i = clamp(Math.floor(t * 30), 0, clip.frames.length - 1),
    p = `${root}/frames/${name}/${clip.frames[i]}`;
  if (!cache.has(p)) {
    cache.set(p, await loadImage(p));
    if (cache.size > 10) cache.delete(cache.keys().next().value);
  }
  return cache.get(p);
}
function round(x, y, w, h, r = 18) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}
function text(
  s,
  x,
  y,
  size,
  color = "#f0eef5",
  weight = 500,
  align = "left",
  font = "Space",
) {
  c.font = `${weight} ${size}px ${font}`;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = "alphabetic";
  c.fillText(s, x, y);
}
function bg(t) {
  c.fillStyle = "#0a0b10";
  c.fillRect(0, 0, W, H);
  let g = c.createRadialGradient(
    W * (0.48 + 0.1 * Math.sin(t * 0.08)),
    H * 0.95,
    0,
    W * 0.5,
    H * 0.95,
    W * 0.65,
  );
  g.addColorStop(0, "#39314a");
  g.addColorStop(0.5, "#191821");
  g.addColorStop(1, "#0a0b10");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  g = c.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#bcb0ff0c");
  g.addColorStop(0.45, "#ffffff00");
  g.addColorStop(1, "#907cce08");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
}
function camera(name, p) {
  const v = vertical;
  let a, b;
  switch (name) {
    case "open": {
      // Follow the real launch: conversation -> launcher -> workspace, without a hard camera jump.
      if (v) {
        a = [660, 465, 735];
        b = [620, 445, 735];
      } else {
        a = [720, 485, 1440];
        b = [720, 410, 1440];
      }
      const q = smooth((p - 0.29) / 0.46);
      return a.map((n, i) => mix(n, b[i], q));
    }
    case "edit":
      a = v ? [720, 300, 650] : [740, 320, 950];
      b = v ? [720, 290, 620] : [700, 270, 760];
      break;
    case "test":
      a = [710, 748, 660];
      b = [705, 748, 650];
      break;
    case "join":
      a = v ? [460, 430, 730] : [610, 375, 1100];
      b = v ? [470, 430, 730] : [620, 345, 1060];
      break;
    case "together":
      a = v ? [495, 345, 720] : [610, 345, 1000];
      b = v ? [540, 345, 720] : [650, 330, 940];
      break;
    case "share":
      return [478, 651, 170];
    case "return":
      a = v ? [1020, 435, 730] : [720, 420, 1440];
      b = v ? [690, 475, 730] : [760, 465, 1340];
      break;
    case "chat":
      a = v ? [700, 480, 735] : [810, 520, 1200];
      b = v ? [700, 480, 735] : [850, 530, 1130];
      break;
  }
  return a.map((n, i) => mix(n, b[i], smooth(p)));
}
function pointer(shot, t, cam, rect) {
  const events = clips[shot.name].events;
  if (!events.length) return;
  // Show short pointer travel and a quiet click pulse, using recorded control positions.
  let e = events.find((x) => t < x.t + 0.5);
  if (!e) e = events.at(-1);
  const dt = t - e.t;
  if (dt < -0.6 || dt > 0.45) return;
  let [cx, cy, sw] = cam,
    sh = (sw * rect.h) / rect.w;
  let px = rect.x + ((e.x - (cx - sw / 2)) * rect.w) / sw,
    py = rect.y + ((e.y - (cy - sh / 2)) * rect.h) / sh;
  if (
    px < rect.x ||
    px > rect.x + rect.w ||
    py < rect.y ||
    py > rect.y + rect.h
  )
    return;
  const incoming = 1 - smooth((dt + 0.6) / 0.6);
  px += 24 * incoming;
  py += 30 * incoming;
  c.save();
  c.globalAlpha *= clamp((dt + 0.6) * 6) * clamp((0.45 - dt) * 6);
  if (dt >= 0) {
    c.beginPath();
    c.arc(px, py, 10 + 28 * dt, 0, Math.PI * 2);
    c.strokeStyle = `rgba(205,189,255,${0.6 * (1 - dt / 0.45)})`;
    c.lineWidth = 2;
    c.stroke();
  }
  c.translate(px, py);
  c.scale(vertical ? 1.5 : 1.1, vertical ? 1.5 : 1.1);
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(0, 22);
  c.lineTo(6, 16);
  c.lineTo(11, 26);
  c.lineTo(16, 24);
  c.lineTo(11, 14);
  c.lineTo(20, 14);
  c.closePath();
  c.fillStyle = "#fff";
  c.strokeStyle = "#262332";
  c.lineWidth = 1.6;
  c.fill();
  c.stroke();
  c.restore();
}
async function scene(shot, t, alpha = 1) {
  let p = clamp((t - shot.a) / (shot.b - shot.a)),
    clip = clips[shot.name];
  let sourceTime = p * Math.max(0.1, clip.duration - 0.12);
  if (shot.name === "share")
    sourceTime = mix(clip.events.at(-1).t - 0.6, clip.events.at(-1).t + 1.3, p);
  if (shot.name === "test")
    sourceTime = mix(
      Math.max(0, clip.duration - 3.5),
      clip.duration - 0.15,
      clamp(p / 0.72),
    );
  if (shot.name === "return")
    sourceTime =
      p < 0.35
        ? mix(1.35, 3.3, p / 0.35)
        : mix(5.4, clip.duration - 0.12, (p - 0.35) / 0.65);
  const img = await frame(shot.name, sourceTime);
  const r = vertical
    ? { x: 48, y: 350, w: 984, h: 1190 }
    : { x: 160, y: 108, w: 1600, h: 900 };
  let cam = camera(shot.name, p);
  if (vertical && (shot.name === "open" || shot.name === "return")) {
    const q = smooth((p - (shot.name === "open" ? 0.44 : 0.25)) / 0.48);
    r.y = mix(600, 350, q);
    r.h = mix(615, 1190, q);
    const end = shot.name === "open" ? [620, 445, 735] : [700, 480, 735];
    cam = [mix(720, end[0], q), 450, (900 * r.w) / r.h];
  }
  if (vertical && shot.name === "edit") Object.assign(r, { y: 490, h: 780 });
  if (shot.name === "test") {
    if (vertical) Object.assign(r, { x: 48, y: 780, w: 984, h: 270 });
    else Object.assign(r, { x: 320, y: 390, w: 1280, h: 300 });
    cam[1] = vertical ? 740 : 723;
  }
  if (shot.name === "share") {
    // An editorial macro of the actual copy control; surrounding form is intentionally outside the crop.
    if (vertical) Object.assign(r, { x: 120, y: 765, w: 840, h: 230 });
    else Object.assign(r, { x: 550, y: 424, w: 820, h: 220 });
    cam = [479, 651, 170];
  }
  let [cx, cy, sw] = cam,
    sh = (sw * r.h) / r.w;
  if (sw > 1440.01 || sh > 900.01)
    throw Error(`Camera exceeds source bounds: ${shot.name}, ${t}`);
  // Keep every camera inside the recorded screen.
  cy = clamp(cy, sh / 2, 900 - sh / 2);
  cx = clamp(cx, sw / 2, 1440 - sw / 2);
  cam = [cx, cy, sw];
  c.save();
  c.globalAlpha *= alpha;
  // Gentle physical drift; no repetitive whipping or bouncing.
  const drift = shot.name === "share" ? 0 : Math.sin((t + 2) * 0.17) * 3;
  c.translate(0, drift);
  const shadowKey = `${r.w}-${r.h}`;
  if (!shadows.has(shadowKey)) {
    const layer = createCanvas(Math.ceil(r.w + 160), Math.ceil(r.h + 160)),
      d = layer.getContext("2d");
    d.shadowColor = "#0009";
    d.shadowBlur = 60;
    d.shadowOffsetY = 24;
    d.beginPath();
    d.roundRect(80, 80, r.w, r.h, vertical ? 22 : 18);
    d.fillStyle = "#16171e";
    d.fill();
    shadows.set(shadowKey, layer);
    if (shadows.size > 4) shadows.delete(shadows.keys().next().value);
  }
  c.drawImage(shadows.get(shadowKey), r.x - 80, r.y - 80);
  c.save();
  round(r.x, r.y, r.w, r.h, vertical ? 22 : 18);
  c.clip();
  c.drawImage(
    img,
    (cx - sw / 2) * 2,
    (cy - sh / 2) * 2,
    sw * 2,
    sh * 2,
    r.x,
    r.y,
    r.w,
    r.h,
  );
  // Very mild edge shade gives the screen depth without obscuring the operation.
  const g = c.createLinearGradient(r.x, 0, r.x + r.w, 0);
  g.addColorStop(0, "#08091010");
  g.addColorStop(0.2, "#0000");
  g.addColorStop(0.8, "#0000");
  g.addColorStop(1, "#08091010");
  c.fillStyle = g;
  c.fillRect(r.x, r.y, r.w, r.h);
  pointer(shot, sourceTime, cam, r);
  c.restore();
  round(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1, vertical ? 22 : 18);
  const edge = c.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
  edge.addColorStop(0, "#e1d5ff57");
  edge.addColorStop(0.4, "#e1d5ff0f");
  edge.addColorStop(1, "#e1d5ff30");
  c.strokeStyle = edge;
  c.lineWidth = 1.4;
  c.stroke();
  c.restore();
}
function mark(x, y, size) {
  c.save();
  c.translate(x, y);
  round(-size / 2, -size / 2, size, size, size * 0.25);
  const g = c.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  g.addColorStop(0, "#ddd3ff");
  g.addColorStop(0.5, "#b8a2f4");
  g.addColorStop(1, "#8172b6");
  c.fillStyle = g;
  c.shadowBlur = 60;
  c.shadowColor = "#b099fa26";
  c.fill();
  c.shadowBlur = 0;
  text("W", 0, size * 0.23, size * 0.65, "#251d3b", 700, "center");
  c.restore();
}
function heading(t) {
  let title =
    t < 5.6
      ? "Right where you are."
      : t < 20.9
        ? "Make something together."
        : "Bring it back.";
  const start = t < 5.6 ? 0 : t < 20.9 ? 5.6 : 20.9;
  let a = smooth((t - start) / 0.5);
  c.save();
  c.globalAlpha = a;
  if (vertical) {
    text("WRKCORD", 72, 128, 23, "#b2a4d2", 600, "left", "Inter");
    text(title, 72, 230 + 12 * (1 - a), 54, "#efedf3", 500);
  } else {
    text(title, 162, 67 + 8 * (1 - a), 36, "#efedf3", 500);
    text("WRKCORD", 1758, 65, 18, "#b7a8d6", 600, "right", "Inter");
  }
  c.restore();
}
function provenance(t, a = 1) {
  c.save();
  c.globalAlpha = a;
  const x = vertical ? 72 : 162,
    y = vertical ? 1632 : 1049;
  if (vertical) {
    text("LIVE WRKCORD PLUGIN", x, y, 20, "#b6adca", 500, "left", "Inter");
    text(
      "Discord UI recreation · edited demonstration",
      x,
      y + 37,
      20,
      "#9993a7",
      400,
      "left",
      "Inter",
    );
  } else {
    text(
      "Live WrkCord plugin  /  Discord UI recreation",
      x,
      y,
      18,
      "#aaa3b8",
      400,
      "left",
      "Inter",
    );
    text("Edited demonstration", 1758, y, 17, "#9791a3", 400, "right", "Inter");
  }
  c.restore();
}
async function draw(t) {
  bg(t);
  if (t < 27.6) {
    let idx = shots.findIndex((s) => t < s.b);
    if (idx < 0) idx = shots.length - 1;
    const shot = shots[idx];
    const intro = smooth(t / 0.45),
      out = 1 - smooth((t - 27) / 0.6);
    await scene(shot, t, intro * out);
    // Short dissolves keep cuts fluid, while every frame still comes from the captured operation.
    const dissolve = 0.28;
    if (idx > 0 && t < shot.a + dissolve) {
      await scene(
        shots[idx - 1],
        shots[idx - 1].b - 0.03,
        (1 - smooth((t - shot.a) / dissolve)) * intro * out,
      );
    }
    c.save();
    c.globalAlpha = out;
    heading(t);
    provenance(t);
    c.restore();
  }
  if (t >= 27) {
    const a = smooth((t - 27) / 0.65);
    c.save();
    c.globalAlpha = a;
    const centerY = vertical ? 820 : 445;
    const s = mix(0.93, 1, smooth((t - 27) / 2.5));
    c.translate(W / 2, centerY);
    c.scale(s, s);
    mark(0, -120, vertical ? 128 : 108);
    text("WrkCord", 0, 45, vertical ? 110 : 104, "#f4f1f9", 600, "center");
    text(
      "Your workspace. Inside Discord.",
      0,
      112,
      vertical ? 33 : 33,
      "#bdb5cc",
      400,
      "center",
      "Inter",
    );
    text(
      "ll2rawll.github.io/WrkCord",
      0,
      vertical ? 270 : 232,
      vertical ? 27 : 25,
      "#d4c3f3",
      400,
      "center",
      "Inter",
    );
    c.restore();
    c.save();
    c.globalAlpha = a;
    text(
      "BetterDiscord plugin · Desktop alpha",
      W / 2,
      H - (vertical ? 250 : 96),
      vertical ? 22 : 20,
      "#8e879b",
      400,
      "center",
      "Inter",
    );
    c.restore();
  }
}
await fs.mkdir(`${root}/review`, { recursive: true });
if (stills) {
  const times = [0.8, 3.4, 7.4, 11.9, 14.9, 18.5, 21.8, 24.9, 26.8, 29];
  for (const t of times) {
    await draw(t);
    await fs.writeFile(
      `${root}/review/${vertical ? "vertical" : "wide"}-${String(t).replace(".", "_")}.jpg`,
      canvas.toBuffer("image/jpeg", 90),
    );
  }
  if (!vertical) {
    await draw(3.4);
    await fs.writeFile(
      "website/dist/assets/trailer-film-v3-poster.webp",
      canvas.toBuffer("image/webp", 94),
    );
  }
  console.log("Rendered review frames");
} else {
  const output = `website/dist/assets/wrkcord-film-v3${vertical ? "-vertical" : ""}.mp4`;
  const ff = spawn(
    "ffmpeg",
    [
      "-y",
      "-v",
      "error",
      "-f",
      "rawvideo",
      "-pixel_format",
      "rgba",
      "-video_size",
      `${W}x${H}`,
      "-framerate",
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
      "-threads",
      "4",
      "-preset",
      "fast",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "256k",
      "-movflags",
      "+faststart",
      "-metadata",
      "title=WrkCord — Right here",
      "-metadata",
      "comment=Actual WrkCord plugin in a local Discord UI recreation; edited demonstration.",
      output,
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  let error;
  ff.on("error", (e) => (error = e));
  ff.stdin.on("error", (e) => (error = e));
  const complete = once(ff, "close");
  for (let i = 0; i < FPS * 30; i++) {
    if (error) throw error;
    await draw(i / FPS);
    if (!ff.stdin.write(canvas.data())) await once(ff.stdin, "drain");
    if (i % 300 === 0)
      console.log(
        `Rendered ${i / FPS}s of ${vertical ? "vertical" : "wide"} film`,
      );
  }
  ff.stdin.end();
  const [code] = await complete;
  if (code) throw Error(`FFmpeg exited ${code}`);
  console.log(output);
}
