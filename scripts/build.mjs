import { build } from "esbuild";
import * as fs from "node:fs/promises";
await fs.mkdir("dist", { recursive: true });
const entries = {
  editor: "monaco-editor/esm/vs/editor/editor.worker.js",
  ts: "monaco-editor/esm/vs/language/typescript/ts.worker.js",
  json: "monaco-editor/esm/vs/language/json/json.worker.js",
  css: "monaco-editor/esm/vs/language/css/css.worker.js",
  html: "monaco-editor/esm/vs/language/html/html.worker.js",
};
const workers = {};
for (const [label, entry] of Object.entries(entries)) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    write: false,
    minify: false,
    legalComments: "inline",
  });
  workers[label] = result.outputFiles[0].text;
}
const result = await build({
  entryPoints: ["packages/ui/index.tsx"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome120",
  write: false,
  outdir: "dist",
  minify: false,
  legalComments: "inline",
  define: { "process.env.NODE_ENV": '"production"' },
  loader: { ".ttf": "dataurl" },
  plugins: [
    {
      name: "bundled-workers",
      setup(build) {
        build.onResolve({ filter: /^workbench:workers$/ }, () => ({
          path: "workers",
          namespace: "workbench",
        }));
        build.onLoad({ filter: /.*/, namespace: "workbench" }, () => ({
          contents: `export default ${JSON.stringify(workers)}`,
          loader: "js",
        }));
      },
    },
  ],
});
const js = result.outputFiles.find((f) => f.path.endsWith(".js")).text;
const css = result.outputFiles.find((f) => f.path.endsWith(".css"))?.text || "";
const html = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; worker-src blob:; connect-src http: https: ws: wss:; img-src data: blob:; font-src data:; frame-src http: https:; object-src 'none'; base-uri 'none'; form-action 'none'"><title>WrkCord</title><style>${css.replaceAll("</style", "<\\/style")}</style></head><body><div id="root"></div><script>${js.replaceAll("</script", "<\\/script")}</script></body></html>`;
await fs.writeFile("dist/index.html", html);
let plugin = await fs.readFile("apps/plugin/plugin.template.cjs", "utf8");
const licenses = await fs.readFile("THIRD_PARTY_NOTICES.md", "utf8");
// Keep the required metadata header first. All runtime code and workers are bundled.
const end = plugin.indexOf("*/") + 2;
plugin =
  plugin.slice(0, end) +
  `\n/*\n${licenses.replaceAll("*/", "* /")}\n*/\nconst WORKBENCH_HTML = ${JSON.stringify(html)};\n` +
  plugin.slice(end);
await fs.writeFile("dist/WrkCord.plugin.js", plugin);
await fs.writeFile(
  "dist/build-info.json",
  JSON.stringify(
    {
      name: "WrkCord",
      version: "0.1.1",
      builtAt: new Date().toISOString(),
      pluginBytes: Buffer.byteLength(plugin),
      htmlBytes: Buffer.byteLength(html),
    },
    null,
    2,
  ),
);
console.log(
  `Built WrkCord standalone app and single-file plugin (${(Buffer.byteLength(plugin) / 1024 / 1024).toFixed(1)} MiB).`,
);
