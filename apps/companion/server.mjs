import http from "node:http";
import * as fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { watch } from "chokidar";
import { DatabaseSync } from "node:sqlite";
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
  localOrigin,
  send,
  string,
  token,
  wsSend,
} from "../../packages/shared/http.mjs";
import { Files } from "./files.mjs";
import { Git, Runs } from "./processes.mjs";
import { Debugger } from "./debugger.mjs";
import { startLanguageServer } from "./lsp.mjs";

const dist = fileURLToPath(new URL("../../dist/", import.meta.url));
export async function createCompanion(options = {}) {
  const rootPaths = options.roots || [process.cwd()];
  const roots = await Promise.all(
    rootPaths.map(async (p) => {
      const real = await fs.realpath(p);
      assert((await fs.stat(real)).isDirectory(), "Root must be a directory");
      return {
        id: hash(real).slice(0, 16),
        path: real,
        name: path.basename(real) || real,
      };
    }),
  );
  const dataDir =
    options.dataDir || path.join(os.homedir(), ".discord-workbench");
  const store = new Store(path.join(dataDir, "local.sqlite"));
  const files = new Files(roots, store),
    git = new Git(files),
    trusted = new Set(),
    tokens = new Map(),
    sockets = new Set(),
    terminals = new Map(),
    languages = new Map(),
    previews = new Map();
  let pairingCode = options.pairingCode || token(),
    pty;
  try {
    pty = await import("node-pty");
  } catch {}
  const runs = new Runs(files, store, (event) => {
    for (const ws of sockets) if (ws.auth) wsSend(ws, event);
  });
  const debuggerService = new Debugger(files, (event) => {
    for (const ws of sockets) if (ws.auth) wsSend(ws, event);
  });
  const attempts = new Map();
  const authenticated = (req) => {
    const t = bearer(req),
      expires = tokens.get(hash(t));
    assert(
      expires && expires > Date.now(),
      "Pair with the companion first",
      401,
    );
    return t;
  };
  const requireTrust = (root) =>
    assert(
      trusted.has(root),
      "Trust this local project before using development tools",
      403,
    );
  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || "";
      assert(
        /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host),
        "Invalid host",
        403,
      );
      if (cors(req, res, localOrigin)) return;
      const u = new URL(req.url, "http://localhost"),
        p = u.pathname;
      if (p === "/health")
        return send(res, 200, {
          service: "discord-workbench-companion",
          protocol: 1,
          version: "0.1.1",
          pty: !!pty,
        });
      if (p === "/" && req.method === "GET") return serveIndex(res);
      if (p === "/api/pair" && req.method === "POST") {
        const ip = req.socket.remoteAddress,
          now = Date.now(),
          recent = (attempts.get(ip) || []).filter((t) => t > now - 60000);
        assert(
          recent.length < 5,
          "Too many pairing attempts. Wait one minute.",
          429,
        );
        recent.push(now);
        attempts.set(ip, recent);
        const body = await json(req, 4096);
        assert(
          equal(body.code, pairingCode),
          "Incorrect or already used pairing code",
          401,
        );
        const credential = token();
        tokens.set(hash(credential), Date.now() + 12 * 60 * 60 * 1000);
        pairingCode = token();
        options.onPairingCode?.(pairingCode);
        return send(res, 200, {
          token: credential,
          roots,
          protocol: 1,
          expiresIn: 43200,
        });
      }
      if (p.startsWith("/preview/")) {
        const parts = p.slice(9).split("/"),
          credential = parts.shift(),
          preview = previews.get(credential);
        assert(preview && preview.expires > Date.now(), "Preview expired", 401);
        const relative = [
          preview.directory,
          decodeURIComponent(parts.join("/")) || "index.html",
        ]
          .filter(Boolean)
          .join("/");
        const content = await fs.readFile(
          await files.resolve(preview.root, relative),
        );
        assert(content.length < 5 * 1024 * 1024, "Preview file too large", 413);
        const ext = path.extname(relative),
          types = {
            ".html": "text/html",
            ".js": "text/javascript",
            ".css": "text/css",
            ".json": "application/json",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".jpg": "image/jpeg",
          };
        res.writeHead(200, {
          "Content-Type": types[ext] || "text/plain",
          "Content-Security-Policy":
            "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' http://127.0.0.1:* http://localhost:*; style-src 'unsafe-inline' http://127.0.0.1:* http://localhost:*; img-src data: http://127.0.0.1:* http://localhost:*; connect-src 'none'",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(content);
        return;
      }
      const credential = authenticated(req);
      const root = u.searchParams.get("root"),
        relative = u.searchParams.get("path") || "";
      if (req.method === "GET") {
        if (p === "/api/roots")
          return send(res, 200, {
            roots: roots.map((r) => ({ ...r, trusted: trusted.has(r.id) })),
            pty: !!pty,
          });
        if (p === "/api/tree")
          return send(res, 200, { entries: await files.tree(root, relative) });
        if (p === "/api/file")
          return send(res, 200, await files.read(root, relative));
        if (p === "/api/search")
          return send(
            res,
            200,
            await files.search(root, u.searchParams.get("q")),
          );
        if (p === "/api/git/status") {
          requireTrust(root);
          return send(res, 200, await git.status(root));
        }
        if (p === "/api/git/diff") {
          requireTrust(root);
          return send(
            res,
            200,
            await git.diff(
              root,
              relative,
              u.searchParams.get("staged") === "true",
            ),
          );
        }
        if (p === "/api/runs") return send(res, 200, { runs: runs.list() });
        if (p === "/api/trash")
          return send(res, 200, { entries: store.list("trash") });
        if (p === "/api/drafts")
          return send(res, 200, { drafts: store.list("draft") });
        if (p === "/api/notes") {
          files.root(root);
          return send(
            res,
            200,
            store.get("notes", root) || { text: "", tasks: [] },
          );
        }
        if (p === "/api/tasks") {
          try {
            return send(
              res,
              200,
              JSON.parse(
                (await files.read(root, ".workbench/tasks.json")).content,
              ),
            );
          } catch {
            return send(res, 200, { tasks: [] });
          }
        }
      }
      if (req.method === "POST") {
        const body = await json(req);
        if (p === "/api/disconnect") {
          tokens.delete(hash(credential));
          for (const ws of sockets)
            if (ws.credential === credential) ws.close(1000, "Unpaired");
          return send(res, 200, { ok: true });
        }
        if (p === "/api/trust") {
          files.root(body.root);
          body.trusted === true
            ? trusted.add(body.root)
            : trusted.delete(body.root);
          if (!body.trusted) {
            for (const [id, t] of terminals)
              if (t.root === body.root) {
                t.pty.kill();
                terminals.delete(id);
              }
            for (const r of runs.active.values())
              if (r.run.root === body.root) runs.stop(r.run.id);
            for (const d of debuggerService.sessions.values())
              if (d.root === body.root) debuggerService.stop(d.id);
            for (const [id, l] of languages)
              if (l.root === body.root) {
                l.process.close();
                languages.delete(id);
              }
          }
          return send(res, 200, { trusted: trusted.has(body.root) });
        }
        if (p === "/api/file")
          return send(
            res,
            200,
            await files.write(
              body.root,
              body.path,
              body.content,
              body.revision,
            ),
          );
        if (p === "/api/mkdir")
          return send(res, 200, await files.mkdir(body.root, body.path));
        if (p === "/api/rename")
          return send(
            res,
            200,
            await files.rename(body.root, body.from, body.to),
          );
        if (p === "/api/trash")
          return send(
            res,
            200,
            await files.trash(body.root, body.path, body.revision),
          );
        if (p === "/api/restore") {
          const entry = store.get("trash", body.id);
          assert(entry, "Unknown trash item", 404);
          const restored = await files.write(
            entry.root,
            entry.path,
            entry.content,
            null,
          );
          store.delete("trash", body.id);
          return send(res, 200, restored);
        }
        if (p === "/api/apply")
          return send(res, 200, await files.apply(body.root, body.files));
        if (p === "/api/snapshot")
          return send(res, 200, await files.snapshot(body.root, body.paths));
        if (p === "/api/git") {
          requireTrust(body.root);
          return send(res, 200, await git.mutate(body.root, body.action, body));
        }
        if (p === "/api/debug/start") {
          requireTrust(body.root);
          return send(res, 200, await debuggerService.start(body, credential));
        }
        if (p === "/api/debug/command") {
          const debug = debuggerService.sessions.get(body.id);
          assert(debug, "Unknown debug session", 404);
          requireTrust(debug.root);
          return send(
            res,
            200,
            await debuggerService.command(body, credential),
          );
        }
        if (p === "/api/run")
          return send(res, 200, await runs.start(body, trusted));
        if (p === "/api/run/stop") {
          runs.stop(body.id);
          return send(res, 200, { ok: true });
        }
        if (p === "/api/draft") {
          string(body.id, "draft id", 300);
          if (body.remove) store.delete("draft", body.id);
          else {
            files.root(body.root);
            files.relative(body.path);
            string(body.content, "draft content", 2 * 1024 * 1024);
            store.set("draft", body.id, {
              root: body.root,
              path: body.path,
              content: body.content,
              revision: body.revision,
              updatedAt: Date.now(),
            });
          }
          return send(res, 200, { ok: true });
        }
        if (p === "/api/notes") {
          files.root(body.root);
          string(body.text, "notes", 200000);
          assert(
            Array.isArray(body.tasks) && body.tasks.length <= 200,
            "Invalid task list",
          );
          for (const t of body.tasks) {
            string(t.id, "task id", 100);
            string(t.title, "task title", 1000);
            assert(
              ["todo", "doing", "done"].includes(t.status),
              "Invalid task status",
            );
          }
          return send(
            res,
            200,
            store.set("notes", body.root, {
              text: body.text,
              tasks: body.tasks,
            }),
          );
        }
        if (p === "/api/preview") {
          requireTrust(body.root);
          await files.resolve(body.root, body.directory || "");
          const id = token();
          previews.set(id, {
            root: body.root,
            directory: body.directory || "",
            expires: Date.now() + 3600000,
          });
          return send(res, 200, { url: `/preview/${id}/` });
        }
        if (p === "/api/request") {
          requireTrust(body.root);
          const target = new URL(body.url);
          assert(
            ["http:", "https:"].includes(target.protocol) &&
              !target.username &&
              !target.password,
            "Only HTTP(S) URLs without credentials are supported",
          );
          assert(
            ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].includes(
              body.method,
            ),
            "Invalid HTTP method",
          );
          const response = await fetch(target, {
            method: body.method,
            headers: body.headers || {},
            body: ["GET", "HEAD"].includes(body.method)
              ? undefined
              : string(body.body || "", "request body", 100000),
            signal: AbortSignal.timeout(15000),
            redirect: "error",
          });
          let text = "",
            size = 0;
          for await (const chunk of response.body || []) {
            size += chunk.length;
            assert(size <= 1024 * 1024, "Response exceeds 1 MiB", 413);
            text += Buffer.from(chunk).toString();
          }
          return send(res, 200, {
            status: response.status,
            headers: Object.fromEntries(response.headers),
            body: text,
          });
        }
        if (p === "/api/database") {
          requireTrust(body.root);
          const target = await files.resolve(body.root, body.path);
          assert(
            /\.(db|sqlite|sqlite3)$/i.test(target),
            "Choose a SQLite database",
          );
          const db = new DatabaseSync(target, {
            readOnly: true,
            allowExtension: false,
          });
          try {
            db.exec("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF;");
            const tables = db
              .prepare(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name LIMIT 100",
              )
              .all();
            let rows = [];
            if (body.table) {
              assert(
                tables.some((x) => x.name === body.table),
                "Unknown table",
              );
              rows = db
                .prepare(
                  `SELECT * FROM "${body.table.replaceAll('"', '""')}" LIMIT 100`,
                )
                .all()
                .map((row) =>
                  Object.fromEntries(
                    Object.entries(row).map(([k, v]) => [
                      k,
                      typeof v === "bigint"
                        ? v.toString()
                        : v instanceof Uint8Array
                          ? `[${v.length} bytes]`
                          : v,
                    ]),
                  ),
                );
            }
            return send(res, 200, { tables, rows });
          } finally {
            db.close();
          }
        }
      }
      send(res, 404, { error: "Unknown endpoint" });
    } catch (e) {
      failure(res, e);
    }
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 65536 });
  server.on("upgrade", (req, socket, head) => {
    if (
      req.url !== "/ws" ||
      (req.headers.origin && !localOrigin(req.headers.origin)) ||
      !/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(
        req.headers.host || "",
      )
    ) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws));
  });
  wss.on("connection", (ws) => {
    sockets.add(ws);
    const authTimer = setTimeout(
      () => ws.close(1008, "Authentication required"),
      5000,
    );
    ws.on("message", async (raw) => {
      try {
        const m = JSON.parse(raw.toString());
        if (!ws.auth) {
          assert(
            m.type === "auth" && tokens.get(hash(m.token || "")) > Date.now(),
            "Unauthorized",
            401,
          );
          ws.auth = true;
          ws.credential = m.token;
          clearTimeout(authTimer);
          wsSend(ws, { type: "ready", protocol: 1 });
          return;
        }
        assert(
          tokens.get(hash(ws.credential)) > Date.now(),
          "Session expired",
          401,
        );
        if (m.type === "files.watch") {
          assert(
            Array.isArray(m.files) && m.files.length <= 24,
            "Watch at most 24 files",
          );
          const generation = (ws.watchSequence = (ws.watchSequence || 0) + 1);
          await ws.fileWatcher?.close();
          const selected = await Promise.all(
            m.files.map(async (f) => ({
              root: f.root,
              path: f.path,
              absolute: await files.resolve(f.root, f.path, true),
            })),
          );
          if (generation !== ws.watchSequence || ws.readyState !== 1) return;
          ws.fileWatcher = watch(
            selected.map((f) => f.absolute),
            {
              ignoreInitial: true,
              awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 },
            },
          );
          ws.fileWatcher.on("all", async (event, absolute) => {
            const file = selected.find((f) => f.absolute === absolute);
            if (!file) return;
            let revision = null;
            try {
              revision = (await files.read(file.root, file.path)).revision;
            } catch {}
            wsSend(ws, {
              type: "file.changed",
              root: file.root,
              path: file.path,
              revision,
              event,
            });
          });
        } else if (m.type === "lsp.open") {
          requireTrust(m.root);
          assert(languages.size < 4, "Language server limit reached", 429);
          const language = startLanguageServer(files, m, (event) =>
            wsSend(ws, event),
          );
          languages.set(language.id, { ...language, ws });
          wsSend(ws, { type: "lsp.opened", id: language.id });
        } else if (m.type === "lsp.send") {
          const language = languages.get(m.id);
          assert(
            language && language.ws === ws,
            "Unknown language server",
            404,
          );
          requireTrust(language.root);
          assert(
            m.message && typeof m.message === "object",
            "Invalid protocol message",
          );
          language.process.send(m.message);
        } else if (m.type === "terminal.open") {
          requireTrust(m.root);
          assert(
            pty,
            "Native PTY support is unavailable. Rebuild node-pty.",
            503,
          );
          assert(terminals.size < 6, "Terminal limit reached", 429);
          const id = token().slice(0, 16),
            shell =
              process.platform === "win32"
                ? "powershell.exe"
                : process.env.SHELL || "/bin/bash";
          const proc = pty.spawn(shell, [], {
            name: "xterm-256color",
            cols: Math.max(20, Math.min(m.cols || 80, 300)),
            rows: Math.max(5, Math.min(m.rows || 24, 100)),
            cwd: files.root(m.root).path,
            env: { ...process.env, TERM: "xterm-256color" },
          });
          terminals.set(id, { pty: proc, ws, root: m.root });
          proc.onData((data) =>
            wsSend(ws, { type: "terminal.data", id, data }),
          );
          proc.onExit((event) => {
            terminals.delete(id);
            wsSend(ws, { type: "terminal.exit", id, ...event });
          });
          wsSend(ws, { type: "terminal.opened", id });
        } else if (m.type.startsWith("terminal.")) {
          const term = terminals.get(m.id);
          assert(term && term.ws === ws, "Unknown terminal", 404);
          requireTrust(term.root);
          if (m.type === "terminal.input") {
            string(m.data, "terminal input", 16384);
            term.pty.write(m.data);
          }
          if (m.type === "terminal.resize")
            term.pty.resize(
              Math.max(20, Math.min(m.cols | 0, 300)),
              Math.max(5, Math.min(m.rows | 0, 100)),
            );
          if (m.type === "terminal.close") {
            term.pty.kill();
            terminals.delete(m.id);
          }
        } else if (m.type === "ping") wsSend(ws, { type: "pong" });
      } catch (e) {
        wsSend(ws, { type: "error", error: e.message });
        if (e.status === 401) ws.close(1008, "Unauthorized");
      }
    });
    ws.on("close", () => {
      clearTimeout(authTimer);
      void ws.fileWatcher?.close();
      sockets.delete(ws);
      for (const [id, l] of languages)
        if (l.ws === ws) {
          l.process.close();
          languages.delete(id);
        }
      for (const [id, t] of terminals)
        if (t.ws === ws) {
          t.pty.kill();
          terminals.delete(id);
        }
    });
    ws.on("error", () => {});
  });
  const heartbeat = setInterval(() => {
    for (const ws of sockets)
      if (ws.auth && !(tokens.get(hash(ws.credential)) > Date.now()))
        ws.close(1008, "Credential expired");
    for (const [key, expiry] of tokens)
      if (expiry < Date.now()) tokens.delete(key);
    for (const [key, value] of previews)
      if (value.expires < Date.now()) previews.delete(key);
  }, 30000);
  heartbeat.unref();
  await new Promise((resolve) =>
    server.listen(options.port ?? 38473, "127.0.0.1", resolve),
  );
  const port = server.address().port;
  return {
    server,
    port,
    roots,
    store,
    files,
    runs,
    get pairingCode() {
      return pairingCode;
    },
    async close() {
      clearInterval(heartbeat);
      for (const ws of sockets) ws.terminate();
      for (const t of terminals.values()) t.pty.kill();
      await debuggerService.close();
      await runs.close();
      await new Promise((resolve) => server.close(resolve));
      wss.close();
      store.close();
    },
  };
}
export async function serveIndex(res) {
  try {
    const content = await fs.readFile(path.join(dist, "index.html"));
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; worker-src blob:; connect-src http: https: ws: wss:; img-src data: blob:; font-src data:; frame-src http: https:; object-src 'none'; base-uri 'none'; form-action 'none'",
      "Referrer-Policy": "no-referrer",
    });
    res.end(content);
  } catch {
    send(res, 503, { error: "Build the workbench first: npm run build" });
  }
}
if (isMain(import.meta.url)) {
  const opts = args();
  const app = await createCompanion({
    roots: opts.root,
    port: Number(opts.port?.[0] || 38473),
    dataDir: opts.data?.[0],
    onPairingCode: (code) => console.log(`Next one-time pairing code: ${code}`),
  });
  console.log(
    `WrkCord companion: http://127.0.0.1:${app.port}\nPairing code: ${app.pairingCode}\nAuthorized roots:\n${app.roots.map((x) => x.path).join("\n")}`,
  );
  for (const signal of ["SIGINT", "SIGTERM"])
    process.once(signal, async () => {
      await app.close();
      process.exit(0);
    });
}
