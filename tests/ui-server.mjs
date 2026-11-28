import http from "node:http";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createCompanion } from "../apps/companion/server.mjs";
import { createRelay } from "../apps/relay/server.mjs";
const directory = await fs.mkdtemp(path.join(os.tmpdir(), "workbench-ui-"));
const project = path.join(directory, "example-project");
await fs.mkdir(project);
await fs.mkdir(path.join(project, "src"));
await fs.writeFile(
  path.join(project, "src", "greet.ts"),
  "export function greet(name: string): string {\n  return `Hello, ${name}!`;\n}\n",
);
await fs.writeFile(
  path.join(project, "README.md"),
  "# Example project\n\nA small project for integration testing.\n",
);
await fs.writeFile(
  path.join(project, "index.html"),
  "<h1>WrkCord preview works</h1>",
);
await fs.writeFile(
  path.join(project, "test.mjs"),
  "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('arithmetic', () => assert.equal(2+2,4));\n",
);
execFileSync("git", ["init"], { cwd: project, stdio: "ignore" });
execFileSync("git", ["config", "user.email", "test@example.com"], {
  cwd: project,
});
execFileSync("git", ["config", "user.name", "Test"], { cwd: project });
const companion = await createCompanion({
  port: 38741,
  roots: [project],
  dataDir: path.join(directory, "local"),
});
const relay = await createRelay({
  port: 38742,
  dataDir: path.join(directory, "relay"),
});
const relaySockets = new Set();
relay.server.on("connection", (socket) => {
  relaySockets.add(socket);
  socket.on("close", () => relaySockets.delete(socket));
});
const harness = `<!doctype html><html><head><title>BetterDiscord integration harness</title></head><body style="background:#32333a;color:white;font-family:system-ui"><h1>Discord host harness</h1><p>The real plugin runs in an opaque sandboxed frame below.</p><script>window.module={exports:{}};window.BdApi={Data:{load:(n,k)=>JSON.parse(localStorage.getItem(n+k)||'null'),save:(n,k,v)=>localStorage.setItem(n+k,JSON.stringify(v))},UI:{showToast:console.log},ContextMenu:{patch:(_id,callback)=>{window.menuPatch=callback;return()=>{window.menuPatch=null;}},buildItem:x=>x}};</script><script src="/plugin.js"></script><script>window.plugin=new module.exports();plugin.start();</script></body></html>`;
const server = http.createServer(async (req, res) => {
  if (req.url === "/disconnect-relay") {
    for (const socket of relaySockets) socket.destroy();
    res.end("disconnected");
    return;
  }
  if (req.url === "/fixture") {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        code: companion.pairingCode,
        root: companion.roots[0].id,
        project,
        admin: relay.adminToken,
        companion: "http://127.0.0.1:38741",
        relay: "http://127.0.0.1:38742",
      }),
    );
  } else if (req.url === "/plugin.js") {
    res.setHeader("Content-Type", "text/javascript");
    res.end(await fs.readFile("dist/WrkCord.plugin.js"));
  } else {
    res.setHeader("Content-Type", "text/html");
    res.end(harness);
  }
});
server.listen(38740, "127.0.0.1");
console.log("WrkCord UI test services ready");
async function close() {
  await companion.close();
  await relay.close();
  server.close();
  await fs.rm(directory, { recursive: true, force: true });
  process.exit(0);
}
process.on("SIGINT", close);
process.on("SIGTERM", close);
