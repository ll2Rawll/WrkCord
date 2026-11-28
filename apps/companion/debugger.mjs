import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { WebSocket } from "ws";
import { assert, string, token } from "../../packages/shared/http.mjs";
import { launch, terminate } from "./processes.mjs";

/** Local Node debugging through the standard inspector protocol. Never exposed to relay guests. */
export class Debugger {
  sessions = new Map();
  constructor(files, notify) {
    this.files = files;
    this.notify = notify;
  }
  view(s) {
    return {
      id: s.id,
      root: s.root,
      path: s.path,
      status: s.status,
      frames: s.frames || [],
      log: s.log || "",
      breakpoints: s.breakpoints || [],
      reason: s.reason,
    };
  }
  emit(s) {
    this.notify({ type: "debug", session: this.view(s) });
  }
  async start(body, credential) {
    assert(
      this.sessions.size < 2,
      "Two debug sessions are already active",
      429,
    );
    const target = await this.files.resolve(body.root, body.path);
    assert(
      /\.(?:js|mjs|cjs)$/.test(target),
      "Node debugger supports .js, .mjs, and .cjs files",
    );
    const argv = body.argv || [];
    assert(Array.isArray(argv) && argv.length < 50, "Invalid arguments");
    argv.forEach((x) => string(x, "argument", 2000));
    const child = launch(
      process.execPath,
      ["--inspect-brk=127.0.0.1:0", target, ...argv],
      {
        cwd: this.files.root(body.root).path,
        env: { ...process.env, NODE_OPTIONS: "" },
      },
    );
    const s = {
      id: token().slice(0, 16),
      credential,
      root: body.root,
      path: body.path,
      status: "starting",
      child,
      log: "",
      scripts: new Map(),
      pending: new Map(),
      sequence: 0,
      breakpoints: [],
    };
    this.sessions.set(s.id, s);
    child.stdin.end();
    child.stdout.on("data", (chunk) => {
      s.log = (s.log + chunk).slice(-65536);
      this.emit(s);
    });
    const inspector = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        terminate(child);
        reject(new Error("Debugger startup timed out"));
      }, 10000);
      let stderr = "";
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
        s.log = (s.log + chunk).slice(-65536);
        const match = stderr.match(/ws:\/\/127\.0\.0\.1:\d+\/[a-zA-Z0-9-]+/);
        if (match) {
          clearTimeout(timeout);
          resolve(match[0]);
        }
        this.emit(s);
      });
      child.once("error", (error) => {
        clearTimeout(timeout);
        this.sessions.delete(s.id);
        reject(error);
      });
      child.once("exit", () => {
        clearTimeout(timeout);
        reject(new Error("Debug target exited before connecting"));
      });
    });
    const ws = new WebSocket(inspector);
    s.ws = ws;
    ws.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.id) {
        const p = s.pending.get(m.id);
        if (p) {
          clearTimeout(p.timer);
          s.pending.delete(m.id);
          m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
        }
        return;
      }
      if (m.method === "Debugger.scriptParsed")
        s.scripts.set(m.params.scriptId, m.params.url);
      if (m.method === "Debugger.paused") {
        s.status = "paused";
        s.reason = m.params.reason;
        s.frames = m.params.callFrames.slice(0, 50).map((f) => {
          let relative = "";
          try {
            const file = fileURLToPath(
              s.scripts.get(f.location.scriptId) || "",
            );
            relative = path.relative(this.files.root(s.root).path, file);
            if (relative.startsWith("..") || path.isAbsolute(relative))
              relative = "";
          } catch {}
          return {
            id: f.callFrameId,
            name: f.functionName || "(anonymous)",
            path: relative,
            line: f.location.lineNumber + 1,
            column: f.location.columnNumber + 1,
            scopes: f.scopeChain.map((scope) => ({
              name: scope.name || scope.type,
              objectId: scope.object.objectId,
            })),
          };
        });
        this.emit(s);
      }
      if (m.method === "Debugger.resumed") {
        s.status = "running";
        s.frames = [];
        this.emit(s);
      }
    });
    ws.on("error", () => {});
    ws.on("close", () => {
      for (const p of s.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error("Debugger disconnected"));
      }
      s.pending.clear();
    });
    await new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });
    child.once("close", () => {
      s.status = "stopped";
      clearTimeout(s.timer);
      ws.close();
      this.sessions.delete(s.id);
      this.emit(s);
    });
    s.timer = setTimeout(() => this.stop(s.id), 300000);
    await this.request(s, "Runtime.enable", {});
    await this.request(s, "Debugger.enable", {});
    await this.request(s, "Runtime.runIfWaitingForDebugger", {});
    return this.view(s);
  }
  request(s, method, params) {
    return new Promise((resolve, reject) => {
      const id = ++s.sequence;
      const timer = setTimeout(() => {
        s.pending.delete(id);
        reject(new Error("Debugger request timed out"));
      }, 10000);
      s.pending.set(id, { resolve, reject, timer });
      s.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async command(body, credential) {
    const s = this.sessions.get(body.id);
    assert(
      s && s.credential === credential,
      "Unknown private debug session",
      404,
    );
    if (body.action === "stop") {
      this.stop(s.id);
      return { ok: true };
    }
    if (
      ["resume", "pause", "stepOver", "stepInto", "stepOut"].includes(
        body.action,
      )
    )
      return this.request(s, `Debugger.${body.action}`, {});
    if (body.action === "breakpoint") {
      const target = await this.files.resolve(s.root, body.path);
      const line = Math.max(1, Math.min(Number(body.line) || 1, 1000000));
      const result = await this.request(s, "Debugger.setBreakpointByUrl", {
        url: pathToFileURL(target).href,
        lineNumber: line - 1,
      });
      s.breakpoints.push({ id: result.breakpointId, path: body.path, line });
      this.emit(s);
      return result;
    }
    if (body.action === "removeBreakpoint") {
      string(body.breakpointId, "breakpoint id", 1000);
      const result = await this.request(s, "Debugger.removeBreakpoint", {
        breakpointId: body.breakpointId,
      });
      s.breakpoints = s.breakpoints.filter((b) => b.id !== body.breakpointId);
      this.emit(s);
      return result;
    }
    if (body.action === "evaluate") {
      string(body.expression, "expression", 5000);
      return body.frame
        ? this.request(s, "Debugger.evaluateOnCallFrame", {
            callFrameId: body.frame,
            expression: body.expression,
            returnByValue: true,
          })
        : this.request(s, "Runtime.evaluate", {
            expression: body.expression,
            returnByValue: true,
            timeout: 2000,
          });
    }
    if (body.action === "variables") {
      string(body.objectId, "object id", 200);
      return this.request(s, "Runtime.getProperties", {
        objectId: body.objectId,
        ownProperties: true,
        generatePreview: true,
      });
    }
    assert(false, "Unsupported debugger command");
  }
  stop(id) {
    const s = this.sessions.get(id);
    if (s) {
      clearTimeout(s.timer);
      terminate(s.child);
      s.ws?.close();
    }
  }
  async close() {
    for (const s of this.sessions.values()) this.stop(s.id);
  }
}
