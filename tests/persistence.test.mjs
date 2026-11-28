import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Store } from "../packages/shared/store.mjs";
import { createRelay } from "../apps/relay/server.mjs";
import { execFileSync } from "node:child_process";
test("SQLite backup includes WAL data and transactions roll back on failure", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "workbench-persist-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, "source.sqlite"),
    dest = path.join(dir, "backup.sqlite");
  const store = new Store(source);
  store.set("draft", "file", { text: "durable" });
  assert.throws(() =>
    store.transaction(() => {
      store.set("draft", "file", { text: "bad" });
      throw new Error("rollback");
    }),
  );
  assert.equal(store.get("draft", "file").text, "durable");
  execFileSync(process.execPath, ["scripts/backup.mjs", source, dest], {
    cwd: process.cwd(),
  });
  const restored = new Store(dest);
  assert.equal(restored.get("draft", "file").text, "durable");
  restored.close();
  store.close();
});
test("relay restart preserves documents and membership credentials", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "workbench-restart-"));
  let relay = await createRelay({
    port: 0,
    dataDir: dir,
    adminToken: "fixed-test-admin",
  });
  t.after(async () => {
    await relay.close();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const create = await fetch(`http://127.0.0.1:${relay.port}/api/sessions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer fixed-test-admin",
    },
    body: JSON.stringify({
      title: "Durable session",
      name: "Alice",
      files: [{ id: "f1", path: "main.ts", text: "persisted source" }],
    }),
  });
  const owner = await create.json();
  assert.ok(owner.token);
  await relay.close();
  relay = await createRelay({
    port: 0,
    dataDir: dir,
    adminToken: "fixed-test-admin",
  });
  const state = await (
    await fetch(`http://127.0.0.1:${relay.port}/api/session`, {
      headers: { Authorization: `Bearer ${owner.token}` },
    })
  ).json();
  assert.equal(state.files[0].text, "persisted source");
  assert.equal(state.role, "owner");
});
