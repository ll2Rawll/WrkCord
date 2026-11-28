import * as fs from "node:fs/promises";
import path from "node:path";
const lock = JSON.parse(await fs.readFile("package-lock.json", "utf8"));
const sections = [
  "# Third-party notices\n\nThe following licenses apply to runtime dependencies. Their upstream copyright and permission notices are reproduced below. Package versions are pinned by package-lock.json.",
];
for (const [directory, record] of Object.entries(lock.packages)) {
  if (!directory || record.dev) continue;
  let pkg;
  try {
    pkg = JSON.parse(
      await fs.readFile(path.join(directory, "package.json"), "utf8"),
    );
  } catch {
    continue;
  }
  const names = (await fs.readdir(directory)).filter((name) =>
    /^(licen[cs]e|copying|notice)(\.|$|-)/i.test(name),
  );
  sections.push(
    `\n## ${pkg.name} ${pkg.version}\n\nLicense: ${typeof pkg.license === "string" ? pkg.license : "See upstream notice"}.`,
  );
  for (const name of names) {
    const target = path.join(directory, name);
    if ((await fs.stat(target)).isFile())
      sections.push(`\n### ${name}\n\n${await fs.readFile(target, "utf8")}`);
  }
}
await fs.writeFile("THIRD_PARTY_NOTICES.md", sections.join("\n") + "\n");
