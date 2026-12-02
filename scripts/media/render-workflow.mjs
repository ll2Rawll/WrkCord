/** WrkCord V4 — a visible, verified outcome, from bug report to shared project.
 * Every product crop comes from actual application footage. Split panels are editorial compositions.
 */
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
const audio = process.argv[2],
  mode = process.argv[3] || "wide",
  V = mode.startsWith("vertical"),
  stills = mode.includes("stills");
if (!audio) throw Error("Pass the original soundtrack path.");
const W = V ? 1080 : 1920,
  H = V ? 1920 : 1080,
  FPS = 60,
  root = "media/work/workflow";
GlobalFonts.registerFromPath("media/assets/Inter.ttf", "Inter");
GlobalFonts.registerFromPath("media/assets/SpaceGrotesk.ttf", "Space");
const canvas = createCanvas(W, H),
  c = canvas.getContext("2d");
const data = JSON.parse(await fs.readFile(`${root}/prepared.json`, "utf8")),
  clips = Object.fromEntries(data.clips.map((x) => [x.name, x])),
  cache = new Map();
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  lerp = (a, b, p) => a + (b - a) * p,
  ease = (x) => {
    x = clamp(x);
    return x * x * x * (x * (x * 6 - 15) + 10);
  };
const slate = "#11151d",
  white = "#f0f3f1",
  muted = "#a5b0b0",
  mint = "#b6d7bb",
  purple = "#c3b2fa";
async function imageAt(name, time = 0, actor = "host") {
  const clip = clips[name],
    entries = clip.frames[actor],
    i = clamp(Math.floor(time * 30), 0, entries.length - 1),
    file = `${root}/frames/${name}-${actor}/${entries[i]}`;
  if (!cache.has(file)) {
    cache.set(file, await loadImage(file));
    if (cache.size > 8) cache.delete(cache.keys().next().value);
  }
  return cache.get(file);
}
const clipTime = (name, p, start = 0, end = clips[name].duration - 0.12) =>
  lerp(start, end, clamp(p));
function rr(x, y, w, h, r = 18) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}
function txt(
  text,
  x,
  y,
  size = 32,
  color = white,
  weight = 500,
  align = "left",
  font = "Space",
) {
  c.font = `${weight} ${size}px ${font}`;
  c.textBaseline = "alphabetic";
  c.textAlign = align;
  c.fillStyle = color;
  c.fillText(text, x, y);
}
function bg(t) {
  c.fillStyle = "#080d12";
  c.fillRect(0, 0, W, H);
  const g = c.createRadialGradient(
    W * (0.65 + 0.03 * Math.sin(t * 0.2)),
    H * 0.82,
    0,
    W * 0.6,
    H * 0.8,
    W * 0.8,
  );
  g.addColorStop(0, "#20322f");
  g.addColorStop(0.45, "#111b20");
  g.addColorStop(1, "#080d12");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  const g2 = c.createLinearGradient(0, 0, W, H);
  g2.addColorStop(0, "#bda6ff0a");
  g2.addColorStop(0.5, "#0000");
  g2.addColorStop(1, "#0000");
  c.fillStyle = g2;
  c.fillRect(0, 0, W, H);
}
function heading(title, sub = "") {
  if (V) {
    txt("WRKCORD", 64, 122, 25, purple, 600, "left", "Inter");
    const lines = title.split("|");
    lines.forEach((s, i) => txt(s, 64, 232 + i * 72, 64));
    if (sub)
      txt(
        sub,
        64,
        330 + (lines.length - 1) * 66,
        28,
        muted,
        400,
        "left",
        "Inter",
      );
  } else {
    txt("WRKCORD", 106, 66, 17, purple, 600, "left", "Inter");
    txt(title.replace("|", " "), 106, 147, 59);
    if (sub) txt(sub, 108, 199, 25, muted, 400, "left", "Inter");
  }
}
function footer() {
  if (V) {
    txt(
      "Live plugin • Discord UI recreation",
      64,
      1740,
      22,
      "#a4b1ad",
      400,
      "left",
      "Inter",
    );
    txt("Edited demonstration", 64, 1777, 20, "#7d8989", 400, "left", "Inter");
  } else {
    txt(
      "Live plugin • Discord UI recreation",
      106,
      1035,
      18,
      "#a4b1ad",
      400,
      "left",
      "Inter",
    );
    txt(
      "Edited demonstration",
      1814,
      1035,
      17,
      "#7d8989",
      400,
      "right",
      "Inter",
    );
  }
}
function label(s, x, y, color = muted) {
  txt(s, x, y, V ? 24 : 19, color, 500, "left", "Inter");
}
function outline(x, y, w, h, color = "#b4cab633") {
  rr(x, y, w, h, 18);
  c.strokeStyle = color;
  c.lineWidth = 1.5;
  c.stroke();
}
function drawImageCrop(img, src, dst, scale = 2) {
  // Uniformly scale the recorded rectangle. Letterbox if needed; never squeeze a screenshot.
  if (
    src.x < -0.01 ||
    src.y < -0.01 ||
    src.x + src.w > 1440.01 ||
    src.y + src.h > 900.01
  )
    throw Error(`Invalid capture crop ${JSON.stringify(src)}`);
  const k = Math.min(dst.w / src.w, dst.h / src.h),
    w = src.w * k,
    h = src.h * k,
    x = dst.x + (dst.w - w) / 2,
    y = dst.y + (dst.h - h) / 2;
  c.drawImage(
    img,
    src.x * scale,
    src.y * scale,
    src.w * scale,
    src.h * scale,
    x,
    y,
    w,
    h,
  );
}
async function pane(
  name,
  time,
  src,
  dst,
  { actor = "host", title = "", color = "#b4cab633", alpha = 1 } = {},
) {
  const img = await imageAt(name, time, actor);
  c.save();
  c.globalAlpha *= alpha;
  for (let i = 4; i > 0; i--) {
    rr(dst.x - i * 3, dst.y + i * 4, dst.w + i * 6, dst.h + i * 2, 18 + i * 3);
    c.fillStyle = "#0000000a";
    c.fill();
  }
  rr(dst.x, dst.y, dst.w, dst.h);
  c.fillStyle = slate;
  c.fill();
  c.save();
  rr(dst.x, dst.y, dst.w, dst.h);
  c.clip();
  drawImageCrop(img, src, dst, data.actors[actor].scale);
  c.restore();
  outline(dst.x, dst.y, dst.w, dst.h, color);
  if (title) label(title, dst.x, dst.y - 19);
  c.restore();
}
function tokenPill(s, x, y) {
  c.font = `500 ${V ? 26 : 21}px Inter`;
  const w = c.measureText(s).width + 36;
  rr(x, y - 31, w, 46, 23);
  c.fillStyle = "#b4d0b418";
  c.fill();
  txt(s, x + 18, y, V ? 26 : 21, mint, 500, "left", "Inter");
}
const scenes = [
  { id: "problem", a: 0, b: 3.37 },
  { id: "workspace", a: 3.37, b: 5.5 },
  { id: "fix", a: 5.5, b: 9.8 },
  { id: "checks", a: 9.8, b: 12.8 },
  { id: "team", a: 12.8, b: 19.8 },
  { id: "return", a: 19.8, b: 22.17 },
  { id: "deliver", a: 22.17, b: 27.1 },
];
async function scene(s, t) {
  const p = clamp((t - s.a) / (s.b - s.a));
  switch (s.id) {
    case "problem": {
      heading("A bug lands|in chat.");
      if (V) {
        await pane(
          "chat-problem",
          1,
          { x: 331, y: 383, w: 680, h: 63 },
          { x: 48, y: 495, w: 984, h: 100 },
          { title: "DISCORD  /  #build-room" },
        );
        await pane("broken", 1, data.regions.preview, {
          x: 48,
          y: 635,
          w: 984,
          h: 471,
        });
        txt(
          "95 seconds should be 1:35.",
          64,
          1210,
          32,
          muted,
          400,
          "left",
          "Inter",
        );
      } else {
        const q = ease(p),
          w = lerp(1420, 900, q),
          h = w * 0.45,
          x = lerp(10, 282, q),
          y = lerp(259, 370, q);
        await pane(
          "chat-problem",
          clipTime("chat-problem", p),
          { x, y, w, h },
          { x: 106, y: 248, w: 1708, h: 769 },
          { title: "DISCORD  /  #build-room" },
        );
      }
      break;
    }
    case "workspace": {
      heading("Open your project.|Stay in Discord.");
      await pane(
        "open",
        clipTime("open", p, 0.25),
        { x: 0, y: 0, w: 1440, h: 900 },
        V
          ? { x: 40, y: 580, w: 1000, h: 625 }
          : { x: 270, y: 245, w: 1380, h: 745 },
        { title: "ORBIT TIMER / PROJECT WORKSPACE" },
      );
      break;
    }
    case "fix": {
      heading("Fix it. See it work.");
      const editT = clipTime("edit", clamp(p / 0.66), 0.25),
        turn = clamp((t - 7.65) / 0.3);
      const code = V
        ? { x: 48, y: 475, w: 984, h: 360 }
        : { x: 106, y: 350, w: 815, h: 395 };
      const previewRect = V
        ? { x: 48, y: 930, w: 984, h: 471 }
        : { x: 979, y: 350, w: 835, h: 400 };
      await pane(
        "edit",
        editT,
        V
          ? { x: 417, y: 217, w: 520, h: 190 }
          : { x: 395, y: 184, w: 560, h: 242 },
        code,
        { title: "EDIT & SAVE  /  src/timer.js" },
      );
      await pane("broken", 1, data.regions.preview, previewRect, {
        title: "SAVED PROJECT PREVIEW",
      });
      if (turn > 0)
        await pane(
          "working",
          clipTime("working", clamp((t - 7.8) / 2)),
          data.regions.preview,
          previewRect,
          { alpha: ease(turn) },
        );
      if (turn > 0.5)
        tokenPill("Correct timer. Working app.", V ? 64 : 979, V ? 1485 : 830);
      break;
    }
    case "checks": {
      heading("Check your work.");
      const st = clipTime(
        "test",
        clamp(p / 0.72),
        Math.max(0, clips.test.duration - 3.6),
      );
      await pane(
        "test",
        st,
        { x: 380, y: 648, w: 670, h: 139 },
        V
          ? { x: 48, y: 700, w: 984, h: 205 }
          : { x: 240, y: 370, w: 1440, h: 300 },
        { title: "PRIVATE TERMINAL  /  npm test" },
      );
      if (p > 0.4) {
        txt("3 passed", V ? 64 : 244, V ? 1075 : 790, V ? 76 : 65, mint);
        txt("0 failed", V ? 64 : 610, V ? 1150 : 786, V ? 34 : 36, muted);
      }
      break;
    }
    case "team": {
      heading("Build together.|In real time.");
      // The two native recordings are aligned on the same edit. Maya edits first;
      // the host view then appears with the received change. Idle time is compressed.
      const reveal = ease((p - 0.12) / 0.14),
        st = lerp(1, 5.7, clamp((p - 0.15) / 0.85));
      const guestTime = p < 0.15 ? lerp(0, 2, p / 0.15) : st + 1;
      const src = { x: 398, y: 170, w: 560, h: 250 },
        guestSrc = { x: 324, y: 132, w: 560, h: 250 };
      if (V) {
        await pane(
          "together",
          st,
          src,
          { x: 48, y: 510 - 24 * (1 - reveal), w: 984, h: 440 },
          { title: "YOU / DISCORD", alpha: reveal },
        );
        await pane(
          "together",
          guestTime,
          guestSrc,
          { x: 48, y: lerp(750, 1065, reveal), w: 984, h: 440 },
          { actor: "guest", title: "MAYA / BROWSER", color: "#c3b2fa66" },
        );
      } else {
        await pane(
          "together",
          st,
          src,
          { x: 106 - 24 * (1 - reveal), y: 350, w: 815, h: 364 },
          { title: "YOU / DISCORD", alpha: reveal },
        );
        await pane(
          "together",
          guestTime,
          guestSrc,
          { x: lerp(552, 999, reveal), y: 350, w: 815, h: 364 },
          { actor: "guest", title: "MAYA / BROWSER", color: "#c3b2fa66" },
        );
        c.save();
        c.globalAlpha *= reveal;
        c.beginPath();
        c.moveTo(937, 532);
        c.lineTo(983, 532);
        c.strokeStyle = mint;
        c.lineWidth = 2;
        c.stroke();
        c.restore();
      }
      if (p > 0.4)
        tokenPill(
          "Team size updated together: 4 → 8",
          V ? 64 : 106,
          V ? 1600 : 825,
        );
      break;
    }
    case "return": {
      heading("Share a working|project.");
      const st = clipTime("return", p, 0.9);
      await pane(
        "return",
        st,
        { x: 0, y: 0, w: 1440, h: 900 },
        V
          ? { x: 40, y: 610, w: 1000, h: 625 }
          : { x: 270, y: 245, w: 1380, h: 745 },
        { title: "BACK TO THE CONVERSATION" },
      );
      break;
    }
    case "deliver": {
      heading("One link.|The project opens.");
      const st = clipTime("artifact", p, 0.25);
      // The recipient gets the actual four-file snapshot; source text is read-only.
      if (V) {
        await pane(
          "chat-result",
          1.0,
          { x: 330, y: 711, w: 410, h: 103 },
          { x: 48, y: 460, w: 984, h: 247 },
          { title: "SHARED IN CHAT" },
        );
        await pane(
          "artifact",
          st,
          { x: 300, y: 48, w: 820, h: 350 },
          { x: 48, y: 900, w: 984, h: 420 },
          { title: "RECIPIENT’S BROWSER" },
        );
        tokenPill("4 files · read-only snapshot", 64, 1560);
      } else {
        await pane(
          "chat-result",
          1.0,
          { x: 330, y: 711, w: 410, h: 103 },
          { x: 106, y: 330, w: 800, h: 201 },
          { title: "SHARED IN CHAT" },
        );
        await pane(
          "artifact",
          st,
          { x: 300, y: 48, w: 820, h: 350 },
          { x: 650, y: 590, w: 1164, h: 400 },
          { title: "RECIPIENT’S BROWSER" },
        );
        tokenPill("4 files · read-only snapshot", 106, 630);
      }
      break;
    }
  }
  footer();
}
function end(t) {
  const p = ease((t - 27.1) / 0.7);
  c.save();
  c.globalAlpha = p;
  const y = V ? 790 : 420;
  c.translate(W / 2, y);
  const z = lerp(0.94, 1, ease((t - 27.1) / 2.6));
  c.scale(z, z);
  rr(-54, -155, 108, 108, 28);
  c.fillStyle = purple;
  c.fill();
  txt("W", 0, -80, 70, "#211c31", 700, "center");
  txt("WrkCord", 0, 62, V ? 120 : 110, white, 600, "center");
  txt(
    "Build where you talk.",
    0,
    135,
    V ? 40 : 36,
    muted,
    400,
    "center",
    "Inter",
  );
  txt(
    "ll2rawll.github.io/WrkCord",
    0,
    264,
    V ? 29 : 26,
    purple,
    400,
    "center",
    "Inter",
  );
  c.restore();
  c.save();
  c.globalAlpha = p;
  txt(
    "BetterDiscord plugin · desktop alpha",
    W / 2,
    H - (V ? 270 : 85),
    V ? 23 : 20,
    "#8d9b9b",
    400,
    "center",
    "Inter",
  );
  c.restore();
}
async function draw(t) {
  bg(t);
  if (t < 27.45) {
    let i = scenes.findIndex((x) => t < x.b);
    if (i < 0) i = scenes.length - 1;
    const s = scenes[i],
      alpha = ease(t / 0.3) * (1 - ease((t - 27.0) / 0.45));
    c.save();
    c.globalAlpha = alpha;
    await scene(s, t);
    c.restore();
    if (i > 0 && t < s.a + 0.22) {
      c.save();
      c.globalAlpha = (1 - ease((t - s.a) / 0.22)) * alpha;
      await scene(scenes[i - 1], scenes[i - 1].b - 0.01);
      c.restore();
    }
  }
  if (t >= 27.1) end(t);
}
await fs.mkdir(`${root}/review`, { recursive: true });
if (stills) {
  for (const t of [
    0.9, 3.9, 6.3, 8.7, 11.9, 15.6, 18.2, 21.3, 24.5, 26.7, 29,
  ]) {
    await draw(t);
    await fs.writeFile(
      `${root}/review/${V ? "vertical" : "wide"}-${t.toFixed(1)}.jpg`,
      canvas.toBuffer("image/jpeg", 92),
    );
  }
  if (!V) {
    await draw(8.7);
    await fs.writeFile(
      "website/dist/assets/trailer-workflow-v4-poster.webp",
      canvas.toBuffer("image/webp", 94),
    );
  }
  console.log("Review frames ready");
} else {
  const output = `website/dist/assets/wrkcord-workflow-v4${V ? "-vertical" : ""}.mp4`,
    ff = spawn(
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
        "title=WrkCord — From bug report to working project",
        "-metadata",
        "comment=Real plugin and project footage; recreated Discord surroundings; edited demonstration.",
        output,
      ],
      { stdio: ["pipe", "ignore", "inherit"] },
    );
  let error;
  ff.on("error", (e) => (error = e));
  ff.stdin.on("error", (e) => (error = e));
  const done = once(ff, "close");
  for (let i = 0; i < 1800; i++) {
    if (error) throw error;
    await draw(i / FPS);
    if (!ff.stdin.write(canvas.data())) await once(ff.stdin, "drain");
    if (i % 300 === 0) console.log(`${i / FPS}s rendered`);
  }
  ff.stdin.end();
  const [code] = await done;
  if (code) throw Error(`ffmpeg exit ${code}`);
  console.log(output);
}
