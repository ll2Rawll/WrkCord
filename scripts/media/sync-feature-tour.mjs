/** Keep website navigation, captions and the feature coverage document on the exact film timeline. */
import fs from "node:fs/promises";
import { chapters, duration } from "./feature-tour.mjs";
const stamp = (s) =>
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
const vtt = (s) => `00:${stamp(s)}.000`;
const escape = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const buttons = chapters
  .slice(0, -1)
  .map(
    (ch) =>
      `<button class="tour-chapter watch-film" data-time="${ch.at}" aria-label="Watch ${escape(ch.id)} at ${stamp(ch.at)}"><time>${stamp(ch.at)}</time><span>${escape(ch.title.replaceAll("\n", " "))}</span><small>${escape(ch.features.join(" · "))}</small></button>`,
  )
  .join("\n");
let html = await fs.readFile("website/dist/index.html", "utf8");
html = html
  .replaceAll("trailer-workflow-v4-poster.webp", "feature-tour-v5-poster.webp")
  .replaceAll("wrkcord-workflow-v4", "wrkcord-features-v5")
  .replaceAll("workflow-v4.vtt", "features-v5.vtt");
html = html
  .replace("A REAL FIX. A SHARED PROJECT.", "THE FULL FEATURE TOUR.")
  .replace(
    "See the work <em>get done.</em>",
    "Explore the <em>whole workspace.</em>",
  )
  .replace(
    "Thirty seconds.<br />Write. Preview. Test. Share.",
    "Ninety seconds.<br />Every tool gets its moment.",
  )
  .replace("00:30 · SOUND ON", "01:30 · SOUND ON")
  .replace("00:30</span>", "01:30</span>")
  .replace(
    "Play the 30-second WrkCord trailer",
    "Play the 90-second WrkCord feature tour",
  )
  .replace(
    "A real code fix and working timer preview in WrkCord",
    "WrkCord feature tour showing its real editor and development tools",
  );
html = html.replace(
  '<a href="assets/wrkcord-demo-v2.mp4">Detailed walkthrough</a>',
  '<a href="assets/wrkcord-workflow-v4.mp4">30-second workflow demo</a>',
);
html = html.replace(
  '<a href="assets/wrkcord-features-v5.mp4">30-second workflow demo</a>',
  '<a href="assets/wrkcord-workflow-v4.mp4">30-second workflow demo</a>',
);
const index = `<!-- feature-tour-index:start -->\n<details class="tour-index"><summary>Explore every feature</summary><div class="tour-chapters">${buttons}</div><p class="tour-inventory"><a href="https://github.com/ll2Rawll/WrkCord/blob/main/docs/FEATURES.md">Read the full implementation inventory</a></p></details>\n<!-- feature-tour-index:end -->`;
if (html.includes("<!-- feature-tour-index:start -->"))
  html = html.replace(
    /<!-- feature-tour-index:start -->[\s\S]*?<!-- feature-tour-index:end -->/,
    index,
  );
else
  html = html.replace(
    '      <section class="details section">',
    index + '\n      <section class="details section">',
  );
await fs.writeFile("website/dist/index.html", html);
await fs.writeFile(
  "website/dist/assets/features-v5.vtt",
  "WEBVTT\n\n" +
    chapters
      .map(
        (ch) =>
          `${vtt(ch.at)} --> ${vtt(ch.end)}\n${ch.title.replaceAll("\n", " ")} ${ch.subtitle}\n${ch.features.join(" • ")}\n`,
      )
      .join("\n"),
);
await fs.writeFile(
  "website/dist/assets/features-v5-chapters.vtt",
  "WEBVTT\n\n" +
    chapters
      .map((ch) => `${vtt(ch.at)} --> ${vtt(ch.end)}\n${ch.id}\n`)
      .join("\n"),
);
await fs.writeFile(
  "media/FEATURE-TOUR.md",
  `# WrkCord full feature tour (V5)\n\n${duration} seconds covering the implemented alpha. The actual built plugin runs unchanged in a labeled local recreation of Discord. Native product recordings and close-ups are edited for readability; the film is not an uncut real-time recording.\n\n| Start | Feature group | Coverage |\n| --- | --- | --- |\n${chapters.map((ch) => `| ${stamp(ch.at)} | ${ch.id} | ${ch.features.join("; ")} |`).join("\n")}\n\nThe language-server shot demonstrates connection configuration, not a running external server. Role, sharing, recovery, and apply dialogs show available controls; the film does not claim every variant is exercised in the edit. The capture verifies saved edits, TypeScript diagnostics, file restoration, a Git commit, private terminal tests, configured tasks, a real Docker snapshot run, Node stepping/evaluation, a working static preview, a local HTTP response, SQLite rows, saved notes, recovered drafts, live editing/following, a review, checkpoint, handoff draft, copied code, artifact creation, and link revocation.\n\nVoice remains a normal manually joined Discord call. No Discord account is accessed and no external message is sent. There is no AI integration, VS Code extension host, or automatic screen sharing in this alpha. See [the implementation inventory](../docs/FEATURES.md) for precise limits.\n\nMusic uses only the supplied opening 30 seconds, repeated with short crossfades to cover this longer tour, then faded out. The original 30-second V4 workflow video remains linked from the site. Music rights remain separate from the code license; see [credits](README.md#credits-and-licensing).\n\nReproduce: build the plugin, run \`FEATURE_PART=1 npm run tour:capture\`, then parts 2 and 3; run \`npm run tour:prepare\`, \`npm run tour:render -- /path/to/audio stills\`, \`vertical-stills\`, \`wide\`, and \`vertical\`. Review the captures before export because native browser timing can vary. \`npm run tour:sync\` regenerates the site chapter index, captions, and this timeline.\n`,
);
console.log("Synced feature tour navigation and descriptions.");
