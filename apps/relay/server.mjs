import http from "node:http";
import path from "node:path";
import os from "node:os";
import { WebSocketServer } from "ws";
import * as Y from "yjs";
import { Store } from "../../packages/shared/store.mjs";
import {
  args,
  assert,
  bearer,
  cors,
  equal,
  failure,
  hash,
  isMain,
  json,
  send,
  string,
  token,
  wsSend,
} from "../../packages/shared/http.mjs";
import { privatePath, scanSecrets } from "../companion/files.mjs";
import { serveIndex } from "../companion/server.mjs";

const roles = ["owner", "editor", "reviewer", "viewer"];
export async function createRelay(options = {}) {
  const store = new Store(
    path.join(
      options.dataDir || path.join(os.homedir(), ".discord-workbench-relay"),
      "relay.sqlite",
    ),
  );
  const admin = options.adminToken || token(),
    rooms = new Map(),
    sockets = new Set();
  function room(id) {
    if (rooms.has(id)) return rooms.get(id);
    const record = store.get("session", id);
    assert(
      record && record.expiresAt > Date.now(),
      "Session expired or not found",
      404,
    );
    const docs = new Map();
    for (const file of record.files) {
      const doc = new Y.Doc();
      doc.getText("text");
      const saved = store.get("document", `${id}:${file.id}`);
      if (saved) Y.applyUpdate(doc, Buffer.from(saved.state, "base64"));
      docs.set(file.id, doc);
    }
    const value = { record, docs };
    rooms.set(id, value);
    return value;
  }
  function member(credential) {
    const m = store.get("membership", hash(credential));
    assert(
      m && !m.revoked && m.expiresAt > Date.now(),
      "Session access expired or revoked",
      401,
    );
    const r = room(m.sessionId);
    assert(r.record.expiresAt > Date.now(), "Session expired", 401);
    return { ...m, room: r };
  }
  function publicMembers(sessionId) {
    return store
      .list("membership")
      .filter(
        (m) =>
          m.sessionId === sessionId && !m.revoked && m.expiresAt > Date.now(),
      )
      .map(({ actor, name, role }) => ({ actor, name, role }));
  }
  function emit(sessionId, message, except) {
    for (const ws of sockets)
      if (ws.member?.sessionId === sessionId && ws !== except)
        wsSend(ws, message);
  }
  function persistDoc(sessionId, fileId, doc) {
    store.set("document", `${sessionId}:${fileId}`, {
      state: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
    });
  }
  function state(m) {
    const r = m.room;
    return {
      id: r.record.id,
      title: r.record.title,
      expiresAt: r.record.expiresAt,
      role: m.role,
      actor: m.actor,
      name: m.name,
      members: publicMembers(m.sessionId),
      files: r.record.files.map((f) => ({
        ...f,
        text: r.docs.get(f.id).getText("text").toString(),
      })),
      comments: store
        .list("comment")
        .filter((c) => c.sessionId === m.sessionId),
      checkpoints: store
        .list("checkpoint")
        .filter((c) => c.sessionId === m.sessionId)
        .map(({ files, ...c }) => c),
    };
  }
  function validateFiles(files) {
    assert(
      Array.isArray(files) && files.length > 0 && files.length <= 200,
      "Select 1–200 files",
    );
    let size = 0;
    const names = new Set(),
      ids = new Set();
    for (const f of files) {
      string(f.path, "file path", 500);
      string(f.text, "file text", 1024 * 1024);
      assert(
        f.path &&
          !f.path.startsWith("/") &&
          !f.path.includes("\\") &&
          !f.path.includes(":") &&
          !f.path.split("/").some((x) => x === ".." || x === "."),
        "Unsafe path",
      );
      assert(
        !privatePath(f.path) && !scanSecrets(f.text).length,
        `Sensitive content excluded: ${f.path}`,
        422,
      );
      assert(!names.has(f.path), "Duplicate file path");
      names.add(f.path);
      f.id = f.id || token().slice(0, 16);
      assert(
        /^[a-zA-Z0-9_-]{1,64}$/.test(f.id) && !ids.has(f.id),
        "Invalid file identity",
      );
      ids.add(f.id);
      size += Buffer.byteLength(f.text);
      assert(size <= 1024 * 1024, "Snapshot exceeds 1 MiB", 413);
    }
  }
  const server = http.createServer(async (req, res) => {
    try {
      if (cors(req, res, () => true)) return;
      const url = new URL(req.url, "http://localhost"),
        p = url.pathname;
      if (p === "/") return serveIndex(res);
      if (p === "/health")
        return send(res, 200, {
          service: "discord-workbench-relay",
          protocol: 1,
          version: "0.1.1",
        });
      if (p === "/api/join" && req.method === "POST") {
        const b = await json(req, 4096),
          invitation = store.get("invite", hash(b.code || ""));
        assert(
          invitation && !invitation.used && invitation.expiresAt > Date.now(),
          "Invitation expired or already used",
          401,
        );
        const r = room(invitation.sessionId);
        assert(
          publicMembers(invitation.sessionId).length < 20,
          "Session participant limit reached",
          429,
        );
        string(b.name, "name", 60);
        assert(b.name.trim(), "Name required");
        const credential = token(),
          m = {
            sessionId: r.record.id,
            actor: token().slice(0, 16),
            name: b.name.trim(),
            role: invitation.role,
            expiresAt: r.record.expiresAt,
          };
        store.transaction(() => {
          store.set("invite", hash(b.code), { ...invitation, used: true });
          store.set("membership", hash(credential), m);
        });
        emit(m.sessionId, {
          type: "members",
          members: publicMembers(m.sessionId),
        });
        return send(res, 200, {
          token: credential,
          ...state({ ...m, room: r }),
        });
      }
      if (p === "/api/artifact" && req.method === "GET") {
        const a = store.get("artifact", url.searchParams.get("id"));
        assert(
          a &&
            !a.revoked &&
            a.expiresAt > Date.now() &&
            equal(a.accessHash, hash(bearer(req))),
          "Artifact unavailable",
          404,
        );
        const { accessHash, manageHash, ...safe } = a;
        return send(res, 200, safe);
      }
      const credential = bearer(req),
        isAdmin = equal(credential, admin);
      if (p === "/api/sessions" && req.method === "POST") {
        assert(
          isAdmin,
          "Relay administrator credential required to create a session",
          401,
        );
        assert(
          store.list("session").length < 50,
          "Relay session quota reached",
          429,
        );
        const b = await json(req);
        validateFiles(b.files);
        string(b.title, "title", 120);
        string(b.name, "name", 60);
        const id = token().slice(0, 16),
          ownerToken = token(),
          expiresAt =
            Date.now() +
            Math.min(Math.max(Number(b.hours) || 24, 1), 168) * 3600000;
        const record = {
          id,
          title: b.title || "Untitled session",
          expiresAt,
          createdAt: Date.now(),
          files: b.files.map(({ id, path, revision }) => ({
            id,
            path,
            baseRevision: /^[a-f0-9]{64}$/.test(revision) ? revision : null,
          })),
        };
        const m = {
          sessionId: id,
          actor: token().slice(0, 16),
          name: b.name || "Host",
          role: "owner",
          expiresAt,
        };
        store.transaction(() => {
          store.set("session", id, record);
          store.set("membership", hash(ownerToken), m);
          for (const f of b.files) {
            const d = new Y.Doc();
            d.getText("text").insert(0, f.text);
            persistDoc(id, f.id, d);
            d.destroy();
          }
        });
        return send(res, 201, {
          token: ownerToken,
          ...state({ ...m, room: room(id) }),
        });
      }
      if (p === "/api/artifact" && req.method === "POST") {
        assert(
          store.list("artifact").length < 250,
          "Artifact quota reached",
          429,
        );
        const m = isAdmin ? null : member(credential);
        assert(
          isAdmin || m.role === "owner",
          "Only the host can publish artifacts",
          403,
        );
        const b = await json(req);
        validateFiles(b.files);
        string(b.title, "title", 120);
        assert(
          ["snippet", "snapshot", "patch", "run"].includes(b.kind),
          "Unknown artifact type",
        );
        const id = token().slice(0, 16),
          access = token(),
          manage = token();
        const artifact = {
          id,
          title: b.title,
          kind: b.kind,
          files: b.files,
          createdAt: Date.now(),
          expiresAt:
            Date.now() +
            Math.min(Math.max(Number(b.hours) || 24, 1), 168) * 3600000,
          accessHash: hash(access),
          manageHash: hash(manage),
          base: b.base || null,
        };
        store.set("artifact", id, artifact);
        return send(res, 201, {
          id,
          access,
          manage,
          expiresAt: artifact.expiresAt,
        });
      }
      if (p === "/api/artifact/revoke" && req.method === "POST") {
        const b = await json(req, 4096),
          a = store.get("artifact", b.id);
        assert(
          a && (isAdmin || equal(a.manageHash, hash(credential))),
          "Not authorized",
          403,
        );
        store.set("artifact", b.id, { ...a, revoked: true });
        return send(res, 200, { ok: true });
      }
      const m = member(credential);
      if (p === "/api/session" && req.method === "GET")
        return send(res, 200, state(m));
      if (req.method === "POST") {
        const b = await json(req);
        if (p === "/api/session/delete") {
          assert(m.role === "owner", "Only the host can delete a session", 403);
          store.set("session", m.sessionId, { ...m.room.record, expiresAt: 0 });
          cleanup();
          return send(res, 200, { ok: true });
        }
        if (p === "/api/invite") {
          assert(m.role === "owner", "Only the host can invite", 403);
          assert(
            ["editor", "reviewer", "viewer"].includes(b.role),
            "Invalid role",
          );
          const code = token();
          store.set("invite", hash(code), {
            sessionId: m.sessionId,
            role: b.role,
            expiresAt: Math.min(m.expiresAt, Date.now() + 3600000),
            used: false,
          });
          return send(res, 201, { code, sessionId: m.sessionId, role: b.role });
        }
        if (p === "/api/member") {
          assert(m.role === "owner", "Only the host manages permissions", 403);
          assert(
            ["editor", "reviewer", "viewer", "revoked"].includes(b.role),
            "Invalid role",
          );
          const target = store
            .list("membership")
            .find((x) => x.sessionId === m.sessionId && x.actor === b.actor);
          assert(
            target && target.actor !== m.actor,
            "Cannot change this participant",
            400,
          );
          const { id, ...record } = target;
          store.set("membership", id, {
            ...record,
            role: b.role === "revoked" ? record.role : b.role,
            revoked: b.role === "revoked",
          });
          for (const ws of sockets)
            if (ws.member?.actor === b.actor) {
              wsSend(ws, { type: "permissions", role: b.role });
              ws.close(1008, "Permissions changed");
            }
          emit(m.sessionId, {
            type: "members",
            members: publicMembers(m.sessionId),
          });
          return send(res, 200, { ok: true });
        }
        if (p === "/api/comment") {
          assert(m.role !== "viewer", "Comment permission required", 403);
          assert(
            store.list("comment").filter((c) => c.sessionId === m.sessionId)
              .length < 500,
            "Session comment quota reached",
            429,
          );
          assert(m.room.docs.has(b.fileId), "Unknown file", 404);
          string(b.text, "comment", 10000);
          assert(b.text.trim(), "Empty comment");
          const current = m.room.docs.get(b.fileId).getText("text").toString();
          const record = {
            sessionId: m.sessionId,
            fileId: b.fileId,
            author: m.name,
            actor: m.actor,
            text: b.text,
            line: Math.max(1, Math.min(Number(b.line) || 1, 1000000)),
            revision: hash(current),
            createdAt: Date.now(),
            resolved: false,
          };
          if (b.suggestion !== undefined) {
            string(b.suggestion, "suggestion", 100000);
            record.suggestion = b.suggestion;
          }
          const id = token().slice(0, 16);
          store.set("comment", id, record);
          emit(m.sessionId, { type: "comment", comment: { id, ...record } });
          return send(res, 201, { id, ...record });
        }
        if (p === "/api/comment/resolve") {
          const c = store.get("comment", b.id);
          assert(c && c.sessionId === m.sessionId, "Unknown comment", 404);
          assert(
            m.role === "owner" || m.actor === c.actor,
            "Not authorized",
            403,
          );
          if (b.apply) {
            assert(
              m.role === "owner" && c.suggestion !== undefined,
              "Only host can apply a suggestion",
              403,
            );
            const d = m.room.docs.get(c.fileId);
            assert(
              hash(d.getText("text").toString()) === c.revision,
              "Suggestion is outdated; review against current text",
              409,
            );
            d.transact(() => {
              d.getText("text").delete(0, d.getText("text").length);
              d.getText("text").insert(0, c.suggestion);
            });
            persistDoc(m.sessionId, c.fileId, d);
            emit(m.sessionId, {
              type: "sync",
              fileId: c.fileId,
              update: Buffer.from(Y.encodeStateAsUpdate(d)).toString("base64"),
            });
          }
          const updated = { ...c, resolved: true };
          store.set("comment", b.id, updated);
          emit(m.sessionId, {
            type: "comment",
            comment: { id: b.id, ...updated },
          });
          return send(res, 200, { ok: true });
        }
        if (p === "/api/checkpoint") {
          assert(
            m.role === "owner" || m.role === "editor",
            "Editing permission required",
            403,
          );
          assert(
            store.list("checkpoint").filter((c) => c.sessionId === m.sessionId)
              .length < 100,
            "Session checkpoint quota reached",
            429,
          );
          string(b.title, "checkpoint title", 120);
          const files = m.room.record.files.map((f) => ({
            ...f,
            text: m.room.docs.get(f.id).getText("text").toString(),
          }));
          const id = token().slice(0, 16),
            record = {
              sessionId: m.sessionId,
              title: b.title || "Checkpoint",
              author: m.name,
              createdAt: Date.now(),
              hash: hash(JSON.stringify(files)),
              files,
            };
          store.set("checkpoint", id, record);
          emit(m.sessionId, {
            type: "checkpoint",
            checkpoint: { ...record, files: undefined, id },
          });
          return send(res, 201, { id, ...record });
        }
      }
      if (p === "/api/checkpoint" && req.method === "GET") {
        const c = store.get("checkpoint", url.searchParams.get("id"));
        assert(c && c.sessionId === m.sessionId, "Unknown checkpoint", 404);
        return send(res, 200, c);
      }
      send(res, 404, { error: "Unknown endpoint" });
    } catch (e) {
      failure(res, e);
    }
  });
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 2 * 1024 * 1024,
  });
  server.on("upgrade", (req, socket, head) => {
    if (req.url !== "/ws") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
  });
  wss.on("connection", (ws) => {
    sockets.add(ws);
    ws.alive = true;
    const timer = setTimeout(
      () => ws.close(1008, "Authentication required"),
      5000,
    );
    let budget = 0,
      windowAt = Date.now();
    ws.on("pong", () => (ws.alive = true));
    ws.on("message", (raw) => {
      try {
        if (Date.now() - windowAt > 1000) {
          windowAt = Date.now();
          budget = 0;
        }
        assert(++budget <= 100, "Rate limit exceeded", 429);
        const message = JSON.parse(raw.toString());
        if (!ws.member) {
          assert(message.type === "auth", "Authentication required", 401);
          ws.member = member(message.token);
          ws.credential = message.token;
          clearTimeout(timer);
          wsSend(ws, { type: "ready", ...state(ws.member) });
          for (const [fileId, doc] of ws.member.room.docs)
            wsSend(ws, {
              type: "sync",
              fileId,
              update: Buffer.from(Y.encodeStateAsUpdate(doc)).toString(
                "base64",
              ),
            });
          return;
        }
        const m = member(ws.credential);
        ws.member = m;
        if (message.type === "update") {
          assert(
            ["owner", "editor"].includes(m.role),
            "Read-only participant",
            403,
          );
          const doc = m.room.docs.get(message.fileId);
          assert(doc, "Unknown document", 404);
          string(message.update, "document update", 1500000);
          const update = Buffer.from(message.update, "base64"),
            candidate = new Y.Doc();
          try {
            candidate.getText("text");
            Y.applyUpdate(candidate, Y.encodeStateAsUpdate(doc));
            Y.applyUpdate(candidate, update);
            assert(
              [...candidate.share.keys()].every((x) => x === "text"),
              "Unknown shared type",
            );
            assert(
              Buffer.byteLength(candidate.getText("text").toString()) <=
                1024 * 1024 &&
                Y.encodeStateAsUpdate(candidate).length <= 4 * 1024 * 1024,
              "Document limit exceeded",
              413,
            );
            persistDoc(m.sessionId, message.fileId, candidate);
            Y.applyUpdate(doc, update);
          } finally {
            candidate.destroy();
          }
          emit(
            m.sessionId,
            {
              type: "update",
              fileId: message.fileId,
              update: message.update,
              actor: m.actor,
            },
            ws,
          );
          wsSend(ws, { type: "ack", sequence: message.sequence });
        } else if (message.type === "presence") {
          assert(m.room.docs.has(message.fileId), "Unknown file");
          const position = message.position || {};
          emit(
            m.sessionId,
            {
              type: "presence",
              actor: m.actor,
              name: m.name,
              fileId: message.fileId,
              position: {
                lineNumber: Math.max(
                  1,
                  Math.min(position.lineNumber | 0, 1000000),
                ),
                column: Math.max(1, Math.min(position.column | 0, 1000000)),
              },
            },
            ws,
          );
        } else if (message.type === "ping") wsSend(ws, { type: "pong" });
      } catch (e) {
        wsSend(ws, { type: "error", error: e.message });
        if (e.status === 401 || e.status === 403)
          ws.close(1008, "Not authorized");
      }
    });
    ws.on("close", () => {
      clearTimeout(timer);
      sockets.delete(ws);
      if (ws.member)
        emit(ws.member.sessionId, {
          type: "presence.left",
          actor: ws.member.actor,
        });
    });
    ws.on("error", () => {});
  });
  function cleanup() {
    const now = Date.now();
    for (const record of store.list("session"))
      if (record.expiresAt <= now) {
        for (const ws of sockets)
          if (ws.member?.sessionId === record.id) {
            wsSend(ws, { type: "permissions", role: "revoked" });
            ws.close(1008, "Session expired");
          }
        const cached = rooms.get(record.id);
        if (cached) {
          for (const d of cached.docs.values()) d.destroy();
          rooms.delete(record.id);
        }
        store.transaction(() => {
          for (const f of record.files)
            store.delete("document", `${record.id}:${f.id}`);
          for (const kind of ["membership", "invite", "comment", "checkpoint"])
            for (const entry of store.list(kind))
              if (entry.sessionId === record.id) store.delete(kind, entry.id);
          store.delete("session", record.id);
        });
      }
    for (const kind of ["artifact", "invite", "membership"])
      for (const entry of store.list(kind))
        if (entry.expiresAt <= now) store.delete(kind, entry.id);
  }
  cleanup();
  const janitor = setInterval(cleanup, 60000);
  janitor.unref();
  const heartbeat = setInterval(() => {
    for (const ws of sockets) {
      if (!ws.alive) {
        ws.terminate();
        continue;
      }
      ws.alive = false;
      ws.ping();
      if (ws.member)
        try {
          member(ws.credential);
        } catch {
          ws.close(1008, "Session expired");
        }
    }
  }, 30000);
  heartbeat.unref();
  await new Promise((resolve) =>
    server.listen(options.port ?? 38474, options.host || "127.0.0.1", resolve),
  );
  return {
    server,
    port: server.address().port,
    adminToken: admin,
    store,
    cleanup,
    async close() {
      clearInterval(janitor);
      clearInterval(heartbeat);
      for (const ws of sockets) ws.terminate();
      await new Promise((resolve) => server.close(resolve));
      wss.close();
      for (const r of rooms.values())
        for (const d of r.docs.values()) d.destroy();
      store.close();
    },
  };
}
if (isMain(import.meta.url)) {
  const opts = args();
  const app = await createRelay({
    port: Number(opts.port?.[0] || 38474),
    host: opts.host?.[0],
    dataDir: opts.data?.[0],
    adminToken: process.env.WORKBENCH_RELAY_ADMIN,
  });
  console.log(
    `WrkCord relay: http://${opts.host?.[0] || "127.0.0.1"}:${app.port}\nAdministrator credential: ${app.adminToken}\nUse TLS termination before exposing this service beyond localhost.`,
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, async () => {
      await app.close();
      process.exit(0);
    });
}
