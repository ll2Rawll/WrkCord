import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { WebSocket } from "ws";
import { createCompanion } from "../apps/companion/server.mjs";
import { createRelay } from "../apps/relay/server.mjs";
export async function fixture(t, kind = "local") {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "workbench-test-"));
  const project = path.join(directory, "project");
  await fs.mkdir(project);
  await fs.writeFile(
    path.join(project, "hello.ts"),
    'export const hello = "world";\n',
  );
  const app =
    kind === "local"
      ? await createCompanion({
          roots: [project],
          port: 0,
          dataDir: path.join(directory, "data"),
        })
      : await createRelay({ port: 0, dataDir: path.join(directory, "data") });
  t.after(async () => {
    await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${app.port}`;
  const request = async (endpoint, body, credential, headers = {}) => {
    const res = await fetch(base + endpoint, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(credential ? { Authorization: `Bearer ${credential}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, ...(await res.json()) };
  };
  const credential =
    kind === "local"
      ? (await request("/api/pair", { code: app.pairingCode })).token
      : app.adminToken;
  return {
    app,
    project,
    directory,
    base,
    credential,
    root: app.roots?.[0].id,
    request: (endpoint, body, auth = credential, headers) =>
      request(endpoint, body, auth, headers),
  };
}
export async function socket(base, credential) {
  const ws = new WebSocket(base.replace("http", "ws") + "/ws");
  const messages = [];
  const waiting = [];
  ws.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    const found = waiting.find((w) => w.predicate(m));
    if (found) {
      waiting.splice(waiting.indexOf(found), 1);
      clearTimeout(found.timer);
      found.resolve(m);
    } else messages.push(m);
  });
  ws.on("error", () => {});
  const next = (predicate) => {
    const i = messages.findIndex(predicate);
    if (i >= 0) return Promise.resolve(messages.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const item = {
        predicate,
        resolve,
        timer: setTimeout(() => {
          waiting.splice(waiting.indexOf(item), 1);
          reject(new Error("WebSocket message timed out"));
        }, 4000),
      };
      waiting.push(item);
    });
  };
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  ws.send(JSON.stringify({ type: "auth", token: credential }));
  return {
    ws,
    next,
    send: (message) => ws.send(JSON.stringify(message)),
    close: () => ws.terminate(),
  };
}
export async function eventually(fn, timeout = 4000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const result = await fn();
    if (result) return result;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("Condition timed out");
}
