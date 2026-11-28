import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import { fixture, socket } from "./helpers.mjs";
const files = [{ id: "file1", path: "hello.ts", text: "hello" }];
async function setup(t) {
  const f = await fixture(t, "relay");
  const owner = await f.request("/api/sessions", {
    title: "Pairing",
    name: "Alice",
    files: structuredClone(files),
  });
  return { ...f, owner };
}
async function invite(f, role, name = "Bob") {
  const invitation = await f.request("/api/invite", { role }, f.owner.token);
  return f.request("/api/join", { code: invitation.code, name }, "");
}
test("session creation is authenticated and invitations are single-use", async (t) => {
  const f = await setup(t);
  assert.equal(
    (await f.request("/api/sessions", { title: "Bad", files }, "")).status,
    401,
  );
  const invitation = await f.request(
    "/api/invite",
    { role: "editor" },
    f.owner.token,
  );
  const join = await f.request(
    "/api/join",
    { code: invitation.code, name: "Bob" },
    "",
  );
  assert.equal(join.status, 200);
  assert.equal(join.role, "editor");
  assert.equal(
    (await f.request("/api/join", { code: invitation.code, name: "Eve" }, ""))
      .status,
    401,
  );
  assert.equal(
    (await f.request("/api/invite", { role: "owner" }, f.owner.token)).status,
    400,
  );
});
test("concurrent Yjs updates converge and checkpoints retain immutable text", async (t) => {
  const f = await setup(t),
    guest = await invite(f, "editor");
  const a = await socket(f.base, f.owner.token),
    b = await socket(f.base, guest.token);
  t.after(() => {
    a.close();
    b.close();
  });
  const da = new Y.Doc(),
    db = new Y.Doc();
  const sa = await a.next((m) => m.type === "sync"),
    sb = await b.next((m) => m.type === "sync");
  Y.applyUpdate(da, Buffer.from(sa.update, "base64"));
  Y.applyUpdate(db, Buffer.from(sb.update, "base64"));
  let ua, ub;
  da.once("update", (u) => (ua = u));
  db.once("update", (u) => (ub = u));
  da.getText("text").insert(5, " A");
  db.getText("text").insert(5, " B");
  a.send({
    type: "update",
    fileId: "file1",
    update: Buffer.from(ua).toString("base64"),
    sequence: 1,
  });
  b.send({
    type: "update",
    fileId: "file1",
    update: Buffer.from(ub).toString("base64"),
    sequence: 1,
  });
  Y.applyUpdate(
    da,
    Buffer.from((await a.next((m) => m.type === "update")).update, "base64"),
  );
  Y.applyUpdate(
    db,
    Buffer.from((await b.next((m) => m.type === "update")).update, "base64"),
  );
  assert.equal(da.getText("text").toString(), db.getText("text").toString());
  assert.ok(da.getText("text").toString().includes("A"));
  assert.ok(da.getText("text").toString().includes("B"));
  const checkpoint = await f.request(
    "/api/checkpoint",
    { title: "Both edits" },
    f.owner.token,
  );
  assert.equal(checkpoint.files[0].text, da.getText("text").toString());
  assert.equal(checkpoint.hash.length, 64);
  da.destroy();
  db.destroy();
});
test("viewer writes are rejected at the relay and cannot forge a different identity", async (t) => {
  const f = await setup(t),
    viewer = await invite(f, "viewer");
  const client = await socket(f.base, viewer.token);
  t.after(() => client.close());
  await client.next((m) => m.type === "ready");
  const d = new Y.Doc();
  d.getText("text").insert(0, "bad");
  client.send({
    type: "update",
    actor: f.owner.actor,
    fileId: "file1",
    update: Buffer.from(Y.encodeStateAsUpdate(d)).toString("base64"),
  });
  assert.match(
    (await client.next((m) => m.type === "error")).error,
    /Read-only/,
  );
  assert.equal(
    (await f.request("/api/session", undefined, f.owner.token)).files[0].text,
    "hello",
  );
  assert.equal(
    (
      await f.request(
        "/api/comment",
        { fileId: "file1", text: "blocked" },
        viewer.token,
      )
    ).status,
    403,
  );
});
test("revocation closes live access and rejects further HTTP requests", async (t) => {
  const f = await setup(t),
    guest = await invite(f, "editor");
  const client = await socket(f.base, guest.token);
  t.after(() => client.close());
  await client.next((m) => m.type === "ready");
  const closed = new Promise((resolve) =>
    client.ws.once("close", (code) => resolve(code)),
  );
  await f.request(
    "/api/member",
    { actor: guest.actor, role: "revoked" },
    f.owner.token,
  );
  assert.equal(await closed, 1008);
  assert.equal(
    (await f.request("/api/session", undefined, guest.token)).status,
    401,
  );
});
test("reviewers propose replacements but only owner applies against the original revision", async (t) => {
  const f = await setup(t),
    reviewer = await invite(f, "reviewer");
  const comment = await f.request(
    "/api/comment",
    { fileId: "file1", text: "Improve greeting", suggestion: "hello world" },
    reviewer.token,
  );
  assert.equal(comment.status, 201);
  assert.equal(
    (
      await f.request(
        "/api/comment/resolve",
        { id: comment.id, apply: true },
        reviewer.token,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await f.request(
        "/api/comment/resolve",
        { id: comment.id, apply: true },
        f.owner.token,
      )
    ).status,
    200,
  );
  assert.equal(
    (await f.request("/api/session", undefined, f.owner.token)).files[0].text,
    "hello world",
  );
  assert.equal(
    (
      await f.request(
        "/api/comment/resolve",
        { id: comment.id, apply: true },
        f.owner.token,
      )
    ).status,
    409,
  );
});
test("artifact access is bearer-scoped and revocable; secrets and duplicate paths are refused", async (t) => {
  const f = await setup(t);
  const a = await f.request("/api/artifact", {
    title: "Share",
    kind: "snapshot",
    files: structuredClone(files),
  });
  assert.equal(a.status, 201);
  assert.equal(
    (await f.request(`/api/artifact?id=${a.id}`, undefined, "")).status,
    404,
  );
  const content = await f.request(
    `/api/artifact?id=${a.id}`,
    undefined,
    a.access,
  );
  assert.equal(content.files[0].text, "hello");
  assert.equal(content.accessHash, undefined);
  assert.equal(content.manageHash, undefined);
  assert.equal(
    (await f.request("/api/artifact/revoke", { id: a.id }, a.manage)).status,
    200,
  );
  assert.equal(
    (await f.request(`/api/artifact?id=${a.id}`, undefined, a.access)).status,
    404,
  );
  assert.equal(
    (
      await f.request("/api/artifact", {
        title: "Bad",
        kind: "snapshot",
        files: [{ path: ".env", text: "SECRET=x" }],
      })
    ).status,
    422,
  );
  assert.equal(
    (
      await f.request("/api/sessions", {
        title: "Bad",
        name: "Alice",
        files: [...structuredClone(files), ...structuredClone(files)],
      })
    ).status,
    400,
  );
});
test("document updates cannot add arbitrary shared roots", async (t) => {
  const f = await setup(t);
  const client = await socket(f.base, f.owner.token);
  t.after(() => client.close());
  await client.next((m) => m.type === "ready");
  const d = new Y.Doc();
  d.getMap("admin").set("role", "owner");
  client.send({
    type: "update",
    fileId: "file1",
    update: Buffer.from(Y.encodeStateAsUpdate(d)).toString("base64"),
  });
  assert.match(
    (await client.next((m) => m.type === "error")).error,
    /Unknown shared type/,
  );
  assert.equal(
    (await f.request("/api/session", undefined, f.owner.token)).files[0].text,
    "hello",
  );
});
test("session deletion removes server documents, memberships, and checkpoints", async (t) => {
  const f = await setup(t);
  const guest = await invite(f, "editor");
  await f.request(
    "/api/checkpoint",
    { title: "Before deletion" },
    f.owner.token,
  );
  assert.equal(
    (await f.request("/api/session/delete", {}, guest.token)).status,
    403,
  );
  assert.equal(
    (await f.request("/api/session/delete", {}, f.owner.token)).status,
    200,
  );
  assert.equal(
    (await f.request("/api/session", undefined, guest.token)).status,
    401,
  );
  assert.equal(f.app.store.list("document").length, 0);
  assert.equal(f.app.store.list("checkpoint").length, 0);
  assert.equal(f.app.store.list("session").length, 0);
});
