import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
const root = path.resolve("website/dist");
const html = await fs.readFile(path.join(root, "index.html"), "utf8");
const css = await fs.readFile(path.join(root, "styles.css"), "utf8");
const js = await fs.readFile(path.join(root, "app.js"), "utf8");
const references = [
  ...html.matchAll(/(?:src|href|poster|data-wide|data-vertical)="([^"#]+)"/g),
].map((x) => x[1]);
references.push(
  ...[...css.matchAll(/url\(['"]?([^)'"\s]+)['"]?\)/g)].map((x) => x[1]),
);
references.push(
  ...[...js.matchAll(/image:\s*['"]([^'"]+)['"]/g)].map(
    (x) => "assets/" + x[1],
  ),
);
for (const asset of new Set(references.filter((x) => !/^https?:/.test(x)))) {
  const file = path.resolve(root, asset);
  assert.ok(file.startsWith(root + path.sep));
  assert.ok((await fs.stat(file)).isFile(), asset);
}
for (const match of html.matchAll(/href="#([^"\s]+)"/g))
  assert.ok(html.includes(`id="${match[1]}"`), `Missing anchor ${match[1]}`);
assert.ok(html.includes('aria-label="WrkCord launch film"'));
assert.ok(css.includes("prefers-reduced-motion"));
assert.ok(!html.includes("localhost"));
assert.ok(!html.includes("TODO"));
assert.ok(
  (await fs.stat(path.join(root, "assets/wrkcord-features-v5.mp4"))).size >
    1000000,
);
console.log(
  `Site check passed: ${new Set(references).size} asset/link references, anchors, local assets, and video present.`,
);
