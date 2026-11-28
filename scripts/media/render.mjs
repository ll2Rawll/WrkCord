/** A feature demonstration, composed from verified recordings of the app. */
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";
import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
const soundtrack = process.argv[2],
  mode = process.argv[3] || "wide",
  vertical = mode.startsWith("vertical");
if (!soundtrack) throw new Error("Supply the original audio path.");
GlobalFonts.registerFromPath("media/assets/SpaceGrotesk.ttf", "Space");
GlobalFonts.registerFromPath("media/assets/Inter.ttf", "Inter");
const W = vertical ? 1080 : 1920,
  H = vertical ? 1920 : 1080,
  canvas = createCanvas(W, H),
  c = canvas.getContext("2d");
const root = "media/work/demo",
  capture = JSON.parse(await fs.readFile(`${root}/capture.json`, "utf8"));
const clips = Object.fromEntries(capture.clips.map((x) => [x.name, x])),
  frames = {},
  cache = new Map();
for (const clip of capture.clips)
  for (const actor of clip.actors)
    frames[`${clip.name}-${actor}`] = clip.frames[actor];
const white = "#f2f3f8",
  purple = "#b8a3ff",
  gray = "#a2adbd",
  green = "#b3efb7",
  red = "#f5a6a6",
  bg = "#090c12";
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)),
  ease = (x) => 1 - Math.pow(1 - clamp(x), 3);
async function shot(name, seconds) {
  const entries = frames[name];
  let i = 0;
  while (i + 1 < entries.length && entries[i + 1].t <= seconds) i++;
  const file = `${root}/frames/${name}/${entries[i].file}`;
  if (!cache.has(file)) {
    cache.set(file, await loadImage(file));
    if (cache.size > 6) cache.delete(cache.keys().next().value);
  }
  return cache.get(file);
}
function txt(
  value,
  x,
  y,
  size = 32,
  color = white,
  weight = 500,
  align = "left",
  font = "Space",
) {
  c.font = `${weight} ${size}px "${font}"`;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = "alphabetic";
  c.fillText(value, x, y);
}
function lines(
  value,
  x,
  y,
  size,
  width,
  color = gray,
  lineHeight = size * 1.45,
) {
  c.font = `400 ${size}px Inter`;
  let line = "",
    row = 0;
  for (const word of value.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (c.measureText(next).width > width && line) {
      txt(line, x, y + row * lineHeight, size, color, 400, "left", "Inter");
      line = word;
      row++;
    } else line = next;
  }
  if (line)
    txt(line, x, y + row * lineHeight, size, color, 400, "left", "Inter");
  return row + 1;
}
function box(x, y, w, h, fill = "#141b26", radius = 15, stroke = "#b7a3ff30") {
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = 1.3;
    c.stroke();
  }
}
function label(value, x, y, color = purple, size = 17) {
  txt(value.toUpperCase(), x, y, size, color, 600, "left", "Inter");
}
function badge(value, x, y, width, color = green) {
  box(x, y, width, 48, "#102019", 8, "#b3efb733");
  txt(value, x + 20, y + 31, 20, color, 500, "left", "Inter");
}
function mark(x, y, s) {
  c.save();
  c.translate(x, y);
  c.scale(s / 100, s / 100);
  c.strokeStyle = purple;
  c.lineWidth = 10;
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(8, 15);
  c.lineTo(27, 83);
  c.lineTo(50, 39);
  c.lineTo(73, 83);
  c.lineTo(92, 15);
  c.stroke();
  c.restore();
}
function bgDraw(t) {
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  const g = c.createRadialGradient(
    W * 0.8,
    H * 0.3,
    0,
    W * 0.8,
    H * 0.3,
    W * 0.8,
  );
  g.addColorStop(0, "#37285430");
  g.addColorStop(1, "#090c1200");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  c.strokeStyle = "#b5a2df12";
  c.beginPath();
  c.moveTo(60, 102);
  c.lineTo(W - 60, 102);
  c.stroke();
  mark(64, 44, 31);
  txt("WrkCord", 111, 73, 27, white, 600);
  txt(
    "BETTERDISCORD  /  DESKTOP ALPHA",
    W - 64,
    70,
    vertical ? 14 : 16,
    gray,
    500,
    "right",
    "Inter",
  );
}
const segments = [0, 3.37, 7.8, 11.73, 16.2, 22.17, 27.1, 30],
  names = ["CONNECT", "CODE", "TEST", "GIT", "TOGETHER", "SHARE"];
function footer(t, index) {
  const y = H - 73,
    left = 64,
    width = W - 128,
    gap = vertical ? 12 : 22,
    cell = (width - gap * 5) / 6;
  for (let i = 0; i < 6; i++) {
    const active = i === index;
    c.fillStyle = active ? purple : "#262333";
    c.fillRect(left + i * (cell + gap), y - 17, cell, 1);
    if (active) {
      c.fillStyle = purple;
      c.fillRect(
        left + i * (cell + gap),
        y - 17,
        cell * clamp((t - segments[i]) / (segments[i + 1] - segments[i])),
        3,
      );
    }
    txt(
      names[i],
      left + i * (cell + gap),
      y + 9,
      vertical ? 14 : 16,
      active ? white : "#757e8e",
      500,
      "left",
      "Inter",
    );
  }
  txt(
    "Actual WrkCord browser UI  ·  Demo project  ·  Workflow condensed",
    W / 2,
    H - 17,
    vertical ? 15 : 16,
    "#6d788a",
    400,
    "center",
    "Inter",
  );
}
function heading(kicker, title, subtitle) {
  label(kicker, 64, vertical ? 166 : 154, purple, vertical ? 18 : 17);
  const titleLines = title.split("\n");
  titleLines.forEach((s, i) =>
    txt(
      s,
      64,
      (vertical ? 266 : 238) + i * (vertical ? 94 : 80),
      vertical ? 82 : 70,
    ),
  );
  if (subtitle)
    lines(
      subtitle,
      64,
      vertical ? 266 + titleLines.length * 94 + 3 : 292,
      vertical ? 28 : 25,
      vertical ? 950 : 1770,
      gray,
      vertical ? 42 : 34,
    );
}
// Frame a crop from the real recording. All pointer rings use actual click coordinates.
async function view(
  name,
  seconds,
  crop,
  dest,
  { caption, pointer = true, fit = "contain", border = true } = {},
) {
  const img = await shot(name, seconds);
  const [sx, sy, sw, sh] = crop,
    [dx, dy, dw, dh] = dest;
  const scale =
    fit === "cover" ? Math.max(dw / sw, dh / sh) : Math.min(dw / sw, dh / sh);
  const w = sw * scale,
    h = sh * scale,
    x = dx + (dw - w) / 2,
    y = dy + (dh - h) / 2;
  if (border) box(dx - 1, dy - 1, dw + 2, dh + 2, "#111722", 13, "#b9a6ed3a");
  c.save();
  c.beginPath();
  c.roundRect(dx, dy, dw, dh, 12);
  c.clip();
  const dpr = img.width / capture.width;
  c.drawImage(img, sx * dpr, sy * dpr, sw * dpr, sh * dpr, x, y, w, h);
  if (pointer) {
    const sep = name.lastIndexOf("-"),
      clip = clips[name.slice(0, sep)],
      actor = name.slice(sep + 1);
    for (const event of clip?.events || []) {
      const age = seconds - event.t;
      if (event.actor !== actor || age < -0.3 || age > 0.65) continue;
      const px = x + (event.x - sx) * scale,
        py = y + (event.y - sy) * scale;
      if (age >= 0) {
        c.beginPath();
        c.arc(px, py, 12 + clamp(age / 0.65) * 35, 0, Math.PI * 2);
        c.strokeStyle = `rgba(198,178,255,${1 - clamp(age / 0.65)})`;
        c.lineWidth = 3;
        c.stroke();
      }
      c.save();
      c.translate(px, py);
      c.fillStyle = "#fff";
      c.strokeStyle = "#1a122d";
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(2, 26);
      c.lineTo(9, 19);
      c.lineTo(15, 30);
      c.lineTo(20, 27);
      c.lineTo(14, 17);
      c.lineTo(24, 15);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }
  }
  c.restore();
  if (caption) txt(caption, dx + 18, dy - 15, 18, gray, 400, "left", "Inter");
}
function timeIn(name, p, start = 0, end) {
  return start + clamp(p) * (end ?? clips[name].duration - 0.15 - start);
}
async function sceneConnect(p) {
  const t = timeIn("connect", p);
  heading(
    "01  /  CONNECT YOUR PROJECT",
    vertical ? "Code inside\nDiscord." : "Code inside Discord.",
    "WrkCord pairs a BetterDiscord workspace with your local tools.",
  );
  if (vertical) {
    label("START THE LOCAL COMPANION", 64, 570, gray, 17);
    box(64, 600, 952, 145);
    txt("npm run companion", 90, 657, 39, purple, 500, "left", "monospace");
    txt("-- --root ./orbit-timer", 90, 706, 32, gray, 400, "left", "monospace");
    await view(
      "connect-host",
      t,
      t < 2.1 ? [460, 265, 520, 375] : [0, 0, 1440, 900],
      [64, 830, 952, 685],
      { caption: "Enter the one-time pairing code" },
    );
    if (t > 2.1) badge("Companion connected", 64, 1570, 410);
  } else {
    label("START THE LOCAL COMPANION", 80, 417, gray);
    box(80, 452, 625, 180);
    txt("npm run companion", 109, 519, 36, purple, 500, "left", "monospace");
    txt(
      "-- --root ./orbit-timer",
      109,
      571,
      30,
      gray,
      400,
      "left",
      "monospace",
    );
    lines(
      "One-time pairing. Your project stays on your machine.",
      84,
      704,
      26,
      560,
    );
    await view(
      "connect-host",
      t,
      t < 2.1 ? [460, 265, 520, 375] : [0, 0, 1440, 900],
      [815, 350, 1025, 590],
      { caption: "PAIR WITH YOUR PROJECT" },
    );
    if (t > 2.1) badge("Companion connected", 82, 806, 373);
  }
}
async function sceneEdit(p) {
  const t = timeIn("edit", p);
  heading(
    "02  /  EDIT & SAVE",
    vertical ? "Fix the code.\nSave the file." : "Fix the code. Save the file.",
    "Replace Math.round with Math.floor to fix the timer.",
  );
  if (vertical) {
    await view("edit-host", t, [310, 95, 600, 245], [64, 555, 952, 440], {
      caption: "src/timer.js  ·  Monaco editor",
    });
    label("THE CHANGE", 64, 1090);
    await view("edit-host", t, [499, 201, 218, 21], [64, 1125, 952, 185], {
      caption: "Close-up of the edit",
    });
    box(64, 1405, 195, 76, "#252039", 10);
    txt("Ctrl + S", 89, 1455, 35, purple);
    if (t > 3.0) badge("Saved to your local project", 284, 1418, 650);
  } else {
    await view(
      "edit-host",
      t,
      [310 + 40 * p, 95 + 30 * p, 780 - 80 * p, 250 - 20 * p],
      [80, 368, 1760, 568],
      {
        caption: "src/timer.js  ·  Monaco editor",
      },
    );
    if (t > 3.0) badge("Ctrl + S   ·   Saved to disk", 1352, 320, 480);
  }
}
async function sceneTests(p) {
  const t = timeIn("tests", p);
  heading(
    "03  /  PRIVATE TERMINAL",
    vertical ? "Run your\nactual tests." : "Run your actual tests.",
    "The local companion runs npm test in the same project.",
  );
  if (vertical) {
    label("COMMAND", 64, 550, gray);
    box(64, 582, 952, 115, "#151d23", 12);
    txt("> npm test", 100, 659, 59, green, 500, "left", "monospace");
    await view("tests-host", t, [306, 698, 490, 169], [64, 790, 952, 480], {
      caption: "Real Node.js test output",
    });
    if (t > 2) {
      txt("3 passed.", 64, 1430, 106, green);
      txt("0 failed.", 64, 1550, 80, white);
    }
  } else {
    box(80, 352, 1760, 98, "#141d23", 12);
    txt(
      "orbit-timer $ npm test",
      112,
      416,
      41,
      green,
      500,
      "left",
      "monospace",
    );
    await view(
      "tests-host",
      t,
      [306, 698, 850 - 80 * p, 169],
      [80, 480, 1760, 390],
      {
        caption: "Real Node.js test output",
      },
    );
    if (t > 2) badge("3 assertions passed  /  0 failed", 1160, 896, 680);
  }
}
async function sceneGit(p) {
  const t = timeIn("commit", p);
  heading(
    "04  /  GIT IN YOUR WORKSPACE",
    vertical
      ? "Review the diff.\nCommit the fix."
      : "Review the diff. Commit the fix.",
    "Stage timer.js and commit “Fix timer rounding”.",
  );
  if (vertical) {
    await view("diff-host", 3.1, [310, 767, 310, 40], [64, 620, 952, 240], {
      caption: "The actual working-tree diff",
    });
    await view("commit-host", t, [75, 189, 216, 176], [180, 1050, 720, 585], {
      caption: "Stage the file, write the message, commit",
    });
    if (t > 2.2) badge("Commit created", 64, 1665, 350);
  } else {
    await view("commit-host", t, [75, 188, 216, 204], [80, 365, 600, 570], {
      caption: "STAGE + COMMIT",
    });
    await view("diff-host", 3.1, [310, 767, 310, 40], [745, 450, 1095, 240], {
      caption: "src/timer.js  ·  actual diff",
    });
    if (t > 2.2) badge("“Fix timer rounding” committed", 745, 824, 700);
  }
}
async function sceneTogether(p) {
  heading(
    "05  /  LIVE COLLABORATION",
    vertical ? "Two people.\nOne shared file." : "Two people. One shared file.",
    "Maya changes the team limit. You see the edit arrive live.",
  );
  if (p < 0.17) {
    const t = timeIn("join", p / 0.17, 0.15, 2.8);
    await view(
      "join-guest",
      t,
      [450, 260, 540, 380],
      vertical ? [64, 600, 952, 800] : [400, 350, 1120, 570],
      { caption: "A teammate joins through a browser" },
    );
    return;
  }
  const t = timeIn("collaborate", (p - 0.17) / 0.83, 0.15, 5.3);
  if (vertical) {
    label("MAYA  /  EDITOR", 64, 565, green, 23);
    await view(
      "collaborate-guest",
      t,
      [350, 280, 290, 56],
      [64, 610, 952, 300],
      { caption: "Editing the shared document" },
    );
    txt("↓", W / 2, 1040, 95, purple, 500, "center");
    label("YOU  /  HOST", 64, 1130, purple, 23);
    await view(
      "collaborate-host",
      t,
      [350, 280, 290, 56],
      [64, 1175, 952, 300],
      { caption: "The change appears in your editor" },
    );
    lines(
      "Browser guests can edit. Your local terminal stays private.",
      64,
      1625,
      30,
      952,
    );
  } else {
    label("MAYA  /  EDITOR", 80, 370, green, 23);
    label("YOU  /  HOST", 1000, 370, purple, 23);
    await view(
      "collaborate-guest",
      t,
      [320, 135, 610, 220],
      [80, 409, 840, 330],
    );
    await view(
      "collaborate-host",
      t,
      [320, 135, 610, 220],
      [1000, 409, 840, 330],
    );
    await view(
      "collaborate-guest",
      t,
      [350, 280, 290, 56],
      [80, 780, 840, 161],
    );
    await view(
      "collaborate-host",
      t,
      [350, 280, 290, 56],
      [1000, 780, 840, 161],
    );
    txt("→", 960, 873, 64, purple, 500, "center");
  }
}
async function sceneShare(p) {
  heading(
    "06  /  SHARE THE WORK",
    vertical
      ? "Code for chat.\nLinks for review."
      : "Code for chat. Links for review.",
    "Copy a Discord code block, or send a read-only snapshot.",
  );
  const event = clips.share.events[0],
    copyCrop = [event.x - 110, event.y - 35, 220, 70];
  if (p < 0.42) {
    const t = timeIn("share", p / 0.42, 0, 0.45);
    if (vertical) {
      label("COPY FOR DISCORD", 64, 625, gray);
      await view("share-host", t, copyCrop, [64, 710, 952, 303]);
      lines(
        "Paste the formatted code into the conversation you choose.",
        64,
        1170,
        38,
        920,
      );
      badge("Code block copied", 64, 1420, 500);
    } else {
      label("COPY FOR DISCORD", 80, 405, gray);
      await view("share-host", t, copyCrop, [80, 475, 980, 312]);
      lines(
        "Formatted code, ready to paste into your chat.",
        1180,
        527,
        36,
        600,
      );
      if (t > 0.2) badge("Code block copied", 1180, 700, 580);
    }
  } else {
    const t = timeIn("artifact", (p - 0.42) / 0.58, 0.5, 3.5);
    if (vertical) {
      label("A READ-ONLY SNAPSHOT", 64, 600, green, 23);
      await view(
        "artifact-viewer",
        t,
        [310, 95, 600, 250],
        [64, 665, 952, 455],
        { caption: "The recipient opens the file in a browser" },
      );
      lines(
        "No plugin required to review. The snapshot stays frozen.",
        64,
        1300,
        38,
        930,
      );
      badge("Snapshot opened", 64, 1540, 500);
    } else {
      await view(
        "artifact-viewer",
        t,
        [310, 95, 780, 255],
        [80, 380, 1760, 560],
        { caption: "RECIPIENT VIEW  /  READ-ONLY SNAPSHOT" },
      );
      badge("Opens in a browser", 1310, 320, 530);
    }
  }
}
async function sceneEnd(p) {
  if (vertical) {
    mark(64, 190, 90);
    txt("WrkCord", 64, 440, 164);
    txt("A workstation", 64, 570, 70);
    txt("for BetterDiscord.", 64, 660, 70, purple);
    await view("tests-host", 4.5, [306, 698, 490, 169], [64, 815, 952, 350]);
    label("GET STARTED", 64, 1290, green, 23);
    txt("Install the plugin.", 64, 1370, 47);
    txt("Start the companion.", 64, 1440, 47);
    txt("ll2rawll.github.io/WrkCord", 64, 1605, 44, purple);
    txt(
      "Open source  ·  Node.js 24+  ·  Desktop alpha",
      64,
      1680,
      22,
      gray,
      400,
      "left",
      "Inter",
    );
  } else {
    mark(80, 180, 88);
    txt("WrkCord", 80, 419, 142);
    txt("A workstation for BetterDiscord.", 80, 515, 55, purple);
    label("GET STARTED", 85, 664, green, 20);
    txt("Install the plugin. Start the companion.", 80, 737, 38);
    box(80, 808, 865, 76, "#b8a3ff", 10);
    txt("ll2rawll.github.io/WrkCord", 113, 860, 42, "#151021");
    await view("tests-host", 4.5, [306, 698, 490, 169], [1100, 250, 740, 270], {
      caption: "WRITE  /  RUN  /  COMMIT  /  COLLABORATE",
    });
    await view(
      "collaborate-guest",
      4,
      [350, 280, 290, 56],
      [1100, 620, 740, 185],
    );
    txt(
      "Open source  ·  Node.js 24+  ·  Desktop alpha",
      1100,
      869,
      22,
      gray,
      400,
      "left",
      "Inter",
    );
  }
}
const scenes = [
  sceneConnect,
  sceneEdit,
  sceneTests,
  sceneGit,
  sceneTogether,
  sceneShare,
  sceneEnd,
];
async function render(t) {
  bgDraw(t);
  let i = segments.findIndex((s, j) => t >= s && t < (segments[j + 1] ?? 31));
  if (i < 0) i = 6;
  const p = (t - segments[i]) / (segments[i + 1] - segments[i]);
  c.save();
  c.globalAlpha = 1;
  await scenes[i](p);
  c.restore();
  footer(t, i);
}
if (mode.endsWith("stills")) {
  for (const t of [1, 4.8, 9.8, 14.5, 19.3, 23.5, 25.7, 28.5]) {
    await render(t);
    await fs.writeFile(
      `${root}/${vertical ? "vertical-" : ""}proof-${t}.jpg`,
      await canvas.encode("jpeg", 94),
    );
  }
  if (!vertical) {
    bgDraw(0);
    label("A REAL PROJECT. SIX REAL WORKFLOWS.", 80, 164, green, 21);
    txt("See WrkCord", 80, 290, 110);
    txt("actually work.", 80, 414, 110, purple);
    lines("Edit. Test. Commit. Build together. Share.", 85, 513, 30, 1300);
    await view("tests-host", 4, [306, 698, 490, 169], [80, 640, 790, 285]);
    await view(
      "collaborate-guest",
      4,
      [350, 280, 290, 56],
      [1030, 675, 790, 210],
    );
    txt(
      "30 seconds  /  Actual interface footage",
      80,
      1020,
      22,
      gray,
      400,
      "left",
      "Inter",
    );
    await fs.writeFile(
      "website/dist/assets/trailer-demo-v2-poster.webp",
      await canvas.encode("webp", 94),
    );
  }
  process.exit(0);
}
const target = vertical
  ? "website/dist/assets/wrkcord-demo-v2-vertical.mp4"
  : "website/dist/assets/wrkcord-demo-v2.mp4";
const ffmpeg = spawn(
  "ffmpeg",
  [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    `${W}x${H}`,
    "-r",
    "30",
    "-i",
    "pipe:0",
    "-i",
    soundtrack,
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
    "17",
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
ffmpeg.stdin.on("error", (e) => {
  if (e.code !== "EPIPE") throw e;
});
const done = once(ffmpeg, "exit");
for (let i = 0; i < 900; i++) {
  await render(i / 30);
  if (!ffmpeg.stdin.write(Buffer.from(c.getImageData(0, 0, W, H).data.buffer)))
    await once(ffmpeg.stdin, "drain");
  if (i % 150 === 0) console.log(`${mode}: ${i / 30}s / 30s`);
}
ffmpeg.stdin.end();
const [code] = await done;
if (code !== 0) throw new Error(`Encoding failed: ${code}`);
console.log(`Rendered ${target}`);
