import * as fs from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
await fs.mkdir("release", { recursive: true });
await fs.copyFile("dist/WrkCord.plugin.js", "release/WrkCord.plugin.js");
const files = [
  "apps",
  "packages",
  "scripts",
  "tests",
  "docs",
  "website",
  "media",
  ".github",
  "dist",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "playwright.config.ts",
  "README.md",
  "LICENSE",
  "THIRD_PARTY_NOTICES.md",
  ".gitignore",
  ".prettierignore",
];
execFileSync("tar", [
  "--exclude=media/work",
  "--exclude=website/.openai",
  "--exclude=website/dist/assets/editor.png",
  "--exclude=website/dist/assets/terminal.png",
  "--exclude=website/dist/assets/git.png",
  "--exclude=website/dist/assets/collaboration.png",
  "--exclude=website/dist/assets/checkpoint.png",
  "-czf",
  "release/wrkcord-0.1.1.tar.gz",
  ...files,
]);
const hashes = [];
for (const file of [
  "WrkCord.plugin.js",
  "wrkcord-0.1.1.tar.gz",
  "WrkCord-Trailer.mp4",
  "WrkCord-Trailer-Vertical.mp4",
]) {
  const bytes = await fs.readFile(`release/${file}`);
  hashes.push(`${createHash("sha256").update(bytes).digest("hex")}  ${file}`);
}
await fs.writeFile("release/SHA256SUMS", hashes.join("\n") + "\n");
console.log(
  "Packaged plugin, source, services, documentation, and SHA-256 checksums in release/.",
);
