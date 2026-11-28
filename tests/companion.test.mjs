import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import http from "node:http";
import { fixture, socket, eventually } from "./helpers.mjs";

test("pairing is one-time, endpoints require auth, and DNS rebinding/origin attacks fail", async (t) => {
  const f = await fixture(t);
  assert.equal((await f.request("/api/roots", undefined, "")).status, 401);
  const code = f.app.pairingCode;
  assert.equal((await f.request("/api/pair", { code })).status, 200);
  assert.equal((await f.request("/api/pair", { code })).status, 401);
  assert.equal(
    (
      await f.request("/api/roots", undefined, f.credential, {
        Origin: "https://evil.example",
      })
    ).status,
    403,
  );
  const badHost = await new Promise((resolve) => {
    http.get(
      f.base + "/api/roots",
      {
        headers: {
          Host: "evil.example",
          Authorization: `Bearer ${f.credential}`,
        },
      },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
  });
  assert.equal(badHost, 403);
  assert.equal(
    (await f.request("/api/roots", undefined, f.credential, { Origin: "null" }))
      .status,
    200,
  );
  await f.request("/api/disconnect", {});
  assert.equal((await f.request("/api/roots")).status, 401);
});
test("revision-checked writes reject lost updates and retain content", async (t) => {
  const f = await fixture(t);
  const old = await f.request(`/api/file?root=${f.root}&path=hello.ts`);
  const results = await Promise.all(
    ["one", "two"].map((content) =>
      f.request("/api/file", {
        root: f.root,
        path: "hello.ts",
        content,
        revision: old.revision,
      }),
    ),
  );
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
  const actual = await fs.readFile(path.join(f.project, "hello.ts"), "utf8");
  assert.ok(["one", "two"].includes(actual));
  assert.equal(
    (
      await f.request("/api/file", {
        root: f.root,
        path: "hello.ts",
        content: "bad",
        revision: null,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await f.request("/api/file", {
        root: f.root,
        path: "hello.ts",
        content: "bad",
      })
    ).status,
    400,
  );
});
test("path traversal, symlinks, unknown roots, and direct git internals are blocked", async (t) => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.directory, "secret.txt"), "secret");
  await fs.symlink(
    path.join(f.directory, "secret.txt"),
    path.join(f.project, "link.txt"),
  );
  for (const p of [
    "../secret.txt",
    "/etc/passwd",
    "C:/Windows/test",
    "a\\..\\secret",
    ".git/config",
  ])
    assert.ok(
      (
        await f.request(
          `/api/file?root=${f.root}&path=${encodeURIComponent(p)}`,
        )
      ).status >= 400,
      p,
    );
  assert.equal(
    (await f.request(`/api/file?root=${f.root}&path=link.txt`)).status,
    403,
  );
  assert.equal(
    (await f.request("/api/file?root=unknown&path=hello.ts")).status,
    404,
  );
  assert.equal(
    (
      await f.request("/api/file", {
        root: f.root,
        path: "link.txt",
        content: "overwrite",
        revision: null,
      })
    ).status,
    403,
  );
  assert.equal(
    await fs.readFile(path.join(f.directory, "secret.txt"), "utf8"),
    "secret",
  );
});
test("create, rename, soft delete, and restore preserve files and reject collisions", async (t) => {
  const f = await fixture(t);
  await f.request("/api/mkdir", { root: f.root, path: "src" });
  assert.equal(
    (
      await f.request("/api/file", {
        root: f.root,
        path: "src/new.ts",
        content: "const x=1;",
        revision: null,
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await f.request("/api/rename", {
        root: f.root,
        from: "src/new.ts",
        to: "hello.ts",
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await f.request("/api/rename", {
        root: f.root,
        from: "src/new.ts",
        to: "src/renamed.ts",
      })
    ).status,
    200,
  );
  const file = await f.request(`/api/file?root=${f.root}&path=src/renamed.ts`);
  const removed = await f.request("/api/trash", {
    root: f.root,
    path: file.path,
    revision: file.revision,
  });
  assert.equal(removed.status, 200);
  assert.equal(
    (await f.request(`/api/file?root=${f.root}&path=src/renamed.ts`)).status,
    404,
  );
  assert.equal(
    (await f.request("/api/restore", { id: removed.trashId })).status,
    200,
  );
  assert.equal(
    await fs.readFile(path.join(f.project, "src/renamed.ts"), "utf8"),
    "const x=1;",
  );
});
test("binary, oversized, and non-UTF8 files are rejected", async (t) => {
  const f = await fixture(t);
  for (const [name, content] of [
    ["binary", Buffer.from([0, 1])],
    ["invalid", Buffer.from([255, 254])],
    ["huge", Buffer.alloc(2 * 1024 * 1024 + 1, 65)],
  ]) {
    await fs.writeFile(path.join(f.project, name), content);
    assert.ok(
      (await f.request(`/api/file?root=${f.root}&path=${name}`)).status >= 400,
    );
  }
});
test("search respects ignore patterns and snapshots reject credentials", async (t) => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.project, ".gitignore"), "ignored.txt\n");
  await fs.writeFile(path.join(f.project, "ignored.txt"), "world");
  await fs.writeFile(path.join(f.project, ".env"), "TOKEN=private");
  const results = await f.request(`/api/search?root=${f.root}&q=world`);
  assert.deepEqual(
    results.results.map((x) => x.path),
    ["hello.ts"],
  );
  assert.equal(
    (await f.request("/api/snapshot", { root: f.root, paths: [".env"] }))
      .status,
    403,
  );
  await fs.writeFile(
    path.join(f.project, "credential.ts"),
    'const apiKey = "abcdefghijklmno12345";',
  );
  assert.equal(
    (
      await f.request("/api/snapshot", {
        root: f.root,
        paths: ["credential.ts"],
      })
    ).status,
    422,
  );
  const safe = await f.request("/api/snapshot", {
    root: f.root,
    paths: ["hello.ts"],
  });
  assert.equal(safe.status, 200);
  assert.equal(safe.files.length, 1);
  assert.equal(safe.hash.length, 64);
});
test("local execution requires trust, passes argument boundaries, and persists result", async (t) => {
  const f = await fixture(t);
  const body = {
    root: f.root,
    executable: process.execPath,
    argv: ["-e", "console.log(process.argv[1])", "a; echo SHOULD_NOT_EXECUTE"],
  };
  assert.equal((await f.request("/api/run", body)).status, 403);
  await f.request("/api/trust", { root: f.root, trusted: true });
  const run = await f.request("/api/run", body);
  assert.equal(run.status, "running");
  const result = await eventually(async () => {
    const r = (await f.request("/api/runs")).runs.find((x) => x.id === run.id);
    return r.status === "passed" ? r : null;
  });
  assert.match(result.log, /a; echo SHOULD_NOT_EXECUTE/);
  assert.equal(result.liveWorkingTree, true);
  assert.equal(result.checkpoint, null);
});
test("task cancellation terminates child process group", async (t) => {
  const f = await fixture(t);
  await f.request("/api/trust", { root: f.root, trusted: true });
  const run = await f.request("/api/run", {
    root: f.root,
    executable: process.execPath,
    argv: ["-e", "setInterval(()=>{},1000)"],
  });
  await f.request("/api/run/stop", { id: run.id });
  await eventually(async () => {
    const r = (await f.request("/api/runs")).runs.find((x) => x.id === run.id);
    return r.status === "cancelled";
  });
});
test("PTY terminal is authenticated, interactive, private, and killed when trust is revoked", async (t) => {
  const f = await fixture(t);
  if (!(await f.request("/health")).pty) {
    t.skip("node-pty unavailable");
    return;
  }
  const client = await socket(f.base, f.credential);
  t.after(() => client.close());
  await client.next((m) => m.type === "ready");
  client.send({ type: "terminal.open", root: f.root });
  assert.match((await client.next((m) => m.type === "error")).error, /Trust/);
  await f.request("/api/trust", { root: f.root, trusted: true });
  client.send({ type: "terminal.open", root: f.root });
  const opened = await client.next((m) => m.type === "terminal.opened");
  client.send({
    type: "terminal.input",
    id: opened.id,
    data: "printf 'WORKBENCH_PTY_OK\\n'\r",
  });
  await client.next(
    (m) => m.type === "terminal.data" && m.data.includes("WORKBENCH_PTY_OK"),
  );
  await f.request("/api/trust", { root: f.root, trusted: false });
  await client.next((m) => m.type === "terminal.exit");
});
test("Git stages and commits a file without interpreting its name as an option", async (t) => {
  const f = await fixture(t);
  execFileSync("git", ["init"], { cwd: f.project, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "test@example.com"], {
    cwd: f.project,
  });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: f.project });
  assert.equal((await f.request(`/api/git/status?root=${f.root}`)).status, 403);
  await f.request("/api/trust", { root: f.root, trusted: true });
  await fs.writeFile(path.join(f.project, "--odd.ts"), "const a=1;");
  assert.equal(
    (
      await f.request("/api/git", {
        root: f.root,
        action: "stage",
        paths: ["hello.ts", "--odd.ts"],
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await f.request("/api/git", {
        root: f.root,
        action: "commit",
        message: "Initial checkpoint",
      })
    ).status,
    200,
  );
  assert.equal(
    (await f.request(`/api/git/status?root=${f.root}`)).files.length,
    0,
  );
});
test("notes and recovery drafts persist and validate their bounds", async (t) => {
  const f = await fixture(t);
  await f.request("/api/notes", {
    root: f.root,
    text: "Decision",
    tasks: [{ id: "t1", title: "Test", status: "todo" }],
  });
  assert.equal((await f.request(`/api/notes?root=${f.root}`)).text, "Decision");
  assert.equal(
    (
      await f.request("/api/notes", {
        root: f.root,
        text: "x",
        tasks: [{ id: "x", title: "y", status: "invalid" }],
      })
    ).status,
    400,
  );
  await f.request("/api/draft", {
    id: "draft1",
    root: f.root,
    path: "hello.ts",
    content: "unsaved",
    revision: null,
  });
  assert.equal((await f.request("/api/drafts")).drafts[0].content, "unsaved");
});
test("static previews are scoped and sandboxed without accepting the main token", async (t) => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.project, "index.html"), "<h1>Preview</h1>");
  await f.request("/api/trust", { root: f.root, trusted: true });
  const preview = await f.request("/api/preview", {
    root: f.root,
    directory: "",
  });
  const res = await fetch(f.base + preview.url);
  assert.equal(res.status, 200);
  assert.match(
    res.headers.get("content-security-policy"),
    /sandbox allow-scripts/,
  );
  assert.match(await res.text(), /Preview/);
  assert.equal(
    (await f.request("/api/roots", undefined, preview.url.split("/")[2]))
      .status,
    401,
  );
});
test("snapshot application preflights base revisions and never silently overwrites local changes", async (t) => {
  const f = await fixture(t),
    file = await f.request(`/api/file?root=${f.root}&path=hello.ts`);
  const conflict = await f.request("/api/apply", {
    root: f.root,
    files: [
      { path: "hello.ts", text: "remote", baseRevision: null },
      { path: "new.txt", text: "new", baseRevision: null },
    ],
  });
  assert.equal(conflict.applied.length, 0);
  assert.equal(conflict.conflicts.length, 1);
  await assert.rejects(fs.stat(path.join(f.project, "new.txt")));
  const applied = await f.request("/api/apply", {
    root: f.root,
    files: [{ path: "hello.ts", text: "remote", baseRevision: file.revision }],
  });
  assert.equal(applied.applied.length, 1);
  assert.equal(
    await fs.readFile(path.join(f.project, "hello.ts"), "utf8"),
    "remote",
  );
});
test("Node debugger pauses, evaluates, installs breakpoints, resumes, and stops", async (t) => {
  const f = await fixture(t);
  await fs.writeFile(
    path.join(f.project, "debug.mjs"),
    "const value=40;\nconst answer=value+2;\nconsole.log(answer);\n",
  );
  assert.equal(
    (await f.request("/api/debug/start", { root: f.root, path: "debug.mjs" }))
      .status,
    403,
  );
  await f.request("/api/trust", { root: f.root, trusted: true });
  const client = await socket(f.base, f.credential);
  t.after(() => client.close());
  await client.next((m) => m.type === "ready");
  const debug = await f.request("/api/debug/start", {
    root: f.root,
    path: "debug.mjs",
  });
  assert.ok(debug.id);
  const paused = await client.next(
    (m) => m.type === "debug" && m.session.status === "paused",
  );
  assert.equal(paused.session.frames[0].path, "debug.mjs");
  const evaluated = await f.request("/api/debug/command", {
    id: debug.id,
    action: "evaluate",
    expression: "20+22",
    frame: paused.session.frames[0].id,
  });
  assert.equal(evaluated.result.value, 42);
  const breakpoint = await f.request("/api/debug/command", {
    id: debug.id,
    action: "breakpoint",
    path: "debug.mjs",
    line: 3,
  });
  assert.ok(breakpoint.breakpointId);
  await f.request("/api/debug/command", { id: debug.id, action: "resume" });
  const nextPause = await client.next(
    (m) =>
      m.type === "debug" &&
      m.session.status === "paused" &&
      m.session.frames[0]?.line === 3,
  );
  assert.ok(nextPause);
  await f.request("/api/debug/command", { id: debug.id, action: "stop" });
});
test("file watches report external revisions without transmitting contents", async (t) => {
  const f = await fixture(t),
    client = await socket(f.base, f.credential);
  t.after(() => client.close());
  await client.next((m) => m.type === "ready");
  client.send({
    type: "files.watch",
    files: [{ root: f.root, path: "hello.ts" }],
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  await fs.writeFile(path.join(f.project, "hello.ts"), "external change");
  const event = await client.next((m) => m.type === "file.changed");
  assert.equal(event.path, "hello.ts");
  assert.equal(event.revision.length, 64);
  assert.equal(event.content, undefined);
});
