import { spawn } from "node:child_process";
import * as fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { assert, string, token, Serial } from "../../packages/shared/http.mjs";

export function launch(executable, argv, options = {}) {
  return spawn(executable, argv, {
    shell: false,
    windowsHide: true,
    detached: process.platform !== "win32",
    ...options,
  });
}
export function terminate(child) {
  if (!child?.pid) return;
  if (process.platform === "win32")
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      windowsHide: true,
    });
  else {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
  }
}
export function capture(executable, argv, options = {}) {
  return new Promise((resolve, reject) => {
    const proc = launch(executable, argv, options);
    let stdout = "",
      stderr = "",
      size = 0;
    const timer = setTimeout(() => {
      terminate(proc);
      reject(new Error("Process timed out"));
    }, options.timeout || 20000);
    const append = (which, data) => {
      size += data.length;
      if (size > 2 * 1024 * 1024) {
        terminate(proc);
        reject(new Error("Process output limit exceeded"));
      } else if (which === "out") stdout += data.toString();
      else stderr += data.toString();
    };
    proc.stdout?.on("data", (x) => append("out", x));
    proc.stderr?.on("data", (x) => append("err", x));
    proc.once("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    proc.once("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
    proc.stdin?.end();
  });
}
export class Git {
  locks = new Serial();
  constructor(files) {
    this.files = files;
  }
  async command(root, argv) {
    const result = await capture(
      "git",
      [
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.hooksPath=/dev/null",
        "-c",
        "core.pager=cat",
        ...argv,
      ],
      {
        cwd: this.files.root(root).path,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: "0",
          GIT_OPTIONAL_LOCKS: "0",
        },
      },
    );
    assert(
      result.code === 0,
      result.stderr.slice(0, 4000) || "Git operation failed",
      422,
    );
    return result.stdout;
  }
  async status(root) {
    const raw = await this.command(root, ["status", "--porcelain=v1", "-z"]);
    const entries = raw.split("\0"),
      files = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (!entry) continue;
      const status = entry.slice(0, 2),
        name = entry.slice(3);
      const oldPath = /[RC]/.test(status) ? entries[++i] : undefined;
      files.push({ path: name, status, oldPath });
    }
    const branch = (
      await this.command(root, ["branch", "--show-current"])
    ).trim();
    return { branch, files };
  }
  async diff(root, file, staged = false) {
    if (file) await this.files.resolve(root, file, true);
    return {
      diff: await this.command(root, [
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        ...(staged ? ["--cached"] : []),
        "--",
        ...(file ? [file] : []),
      ]),
    };
  }
  async mutate(root, action, body) {
    return this.locks.run(root, async () => {
      let argv;
      if (["stage", "unstage"].includes(action)) {
        assert(
          Array.isArray(body.paths) &&
            body.paths.length &&
            body.paths.length <= 200,
          "Select files",
        );
        for (const p of body.paths) await this.files.resolve(root, p, true);
        argv =
          action === "stage"
            ? ["add", "--", ...body.paths]
            : ["reset", "HEAD", "--", ...body.paths];
      } else if (action === "commit") {
        string(body.message, "commit message", 5000);
        assert(body.message.trim(), "Commit message required");
        argv = ["commit", "-m", body.message];
      } else if (action === "branch") {
        assert(
          /^[a-zA-Z0-9][a-zA-Z0-9/_-]{0,120}$/.test(body.name),
          "Invalid branch name",
        );
        argv = ["switch", "-c", body.name];
      } else if (action === "fetch") argv = ["fetch", "--all", "--prune"];
      else if (action === "pull") argv = ["pull", "--ff-only"];
      else if (action === "push") argv = ["push"];
      else if (action === "stash")
        argv = ["stash", "push", "-m", "WrkCord"];
      else assert(false, "Unsupported Git action");
      return {
        output: await this.command(root, argv),
        ...(await this.status(root)),
      };
    });
  }
}
export class Runs {
  active = new Map();
  constructor(files, store, notify = () => {}) {
    this.files = files;
    this.store = store;
    this.notify = notify;
  }
  async start(body, trusted) {
    const {
      root,
      executable,
      argv = [],
      mode = "local",
      image = "node:22-alpine",
    } = body;
    this.files.root(root);
    string(executable, "executable", 500);
    assert(executable && !executable.startsWith("-"), "Invalid executable");
    assert(Array.isArray(argv) && argv.length <= 100, "Invalid arguments");
    argv.forEach((x) => string(x, "argument", 4000));
    assert(["local", "isolated"].includes(mode), "Unknown execution mode");
    assert(this.active.size < 4, "Four tasks are already running", 429);
    if (mode === "local")
      assert(
        trusted.has(root),
        "Trust this project before local execution",
        403,
      );
    const id = token().slice(0, 16);
    const run = {
      id,
      root,
      executable,
      argv,
      mode,
      startedAt: Date.now(),
      status: "running",
      log: "",
      checkpoint: null,
      liveWorkingTree: mode === "local",
    };
    let command = executable,
      commandArgs = argv,
      cwd = this.files.root(root).path,
      temp;
    if (mode === "isolated") {
      assert(
        /^[a-zA-Z0-9][a-zA-Z0-9./:@_-]{0,200}$/.test(image),
        "Invalid container image",
      );
      const snapshot = await this.files.snapshot(root, body.paths);
      temp = await fs.mkdtemp(path.join(os.tmpdir(), "workbench-run-"));
      for (const file of snapshot.files) {
        const target = path.join(temp, file.path);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, file.text);
      }
      run.checkpoint = snapshot.hash;
      const containerName = `workbench-${id.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
      run.containerName = containerName;
      command = "docker";
      commandArgs = [
        "run",
        "--rm",
        "--name",
        containerName,
        "--pull=never",
        "--network=none",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--read-only",
        "--memory=512m",
        "--cpus=1",
        "--pids-limit=128",
        "--tmpfs",
        "/tmp:rw,noexec,nosuid,size=64m",
        "--mount",
        `type=bind,src=${temp},dst=/workspace`,
        "--workdir",
        "/workspace",
        ...(process.getuid
          ? ["--user", `${process.getuid()}:${process.getgid()}`]
          : []),
        image,
        executable,
        ...argv,
      ];
    }
    const child = launch(command, commandArgs, {
      cwd,
      env:
        mode === "local"
          ? process.env
          : { PATH: process.env.PATH, HOME: process.env.HOME },
    });
    const append = (data) => {
      run.log = (run.log + data.toString()).slice(-262144);
      this.notify({ type: "run", run: { ...run } });
    };
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    child.stdin.end();
    const timeout = Math.max(
      1000,
      Math.min(Number(body.timeout) || 60000, 300000),
    );
    const timer = setTimeout(() => this.stop(id), timeout);
    this.active.set(id, { child, run, timer, temp });
    this.store.set("run", id, run);
    child.on("error", (e) => append(`\n${e.message}\n`));
    child.on("close", async (code) => {
      clearTimeout(timer);
      run.code = code;
      run.status =
        run.status === "cancelled"
          ? "cancelled"
          : code === 0
            ? "passed"
            : "failed";
      run.endedAt = Date.now();
      this.store.set("run", id, run);
      this.active.delete(id);
      this.notify({ type: "run", run });
      if (temp) await fs.rm(temp, { recursive: true, force: true });
    });
    return run;
  }
  stop(id) {
    const entry = this.active.get(id);
    if (entry) {
      entry.run.status = "cancelled";
      terminate(entry.child);
      if (entry.run.containerName)
        capture("docker", ["rm", "-f", entry.run.containerName]).catch(
          () => {},
        );
    }
  }
  list() {
    const stored = this.store.list("run").slice(-30);
    return stored
      .map(
        (x) =>
          this.active.get(x.id)?.run ||
          (x.status === "running" ? { ...x, status: "interrupted" } : x),
      )
      .reverse();
  }
  async close() {
    const entries = [...this.active.values()];
    for (const { run } of entries) this.stop(run.id);
    await Promise.all(
      entries.map(
        ({ child }) => new Promise((resolve) => child.once("close", resolve)),
      ),
    );
  }
}
