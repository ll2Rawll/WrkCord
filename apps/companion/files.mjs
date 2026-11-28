import * as fs from "node:fs/promises";
import path from "node:path";
import ignore from "ignore";
import {
  assert,
  hash,
  HttpError,
  Serial,
  string,
  token,
} from "../../packages/shared/http.mjs";

export const MAX_FILE = 2 * 1024 * 1024;
export const privatePath = (name) =>
  /(^|\/)(\.env(?:\..*)?|\.git|\.ssh|\.aws|\.npmrc|\.pypirc|credentials(?:\.json)?|id_(?:rsa|ed25519)|[^/]*\.(?:pem|key|p12|pfx))($|\/)/i.test(
    name,
  );
const excluded = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  ".venv",
  "__pycache__",
  "coverage",
]);
export class Files {
  locks = new Serial();
  constructor(roots, store) {
    this.roots = roots;
    this.store = store;
  }
  root(id) {
    const root = this.roots.find((x) => x.id === id);
    assert(root, "Unknown root", 404);
    return root;
  }
  relative(value = "") {
    string(value, "path");
    assert(
      !path.isAbsolute(value) &&
        !value.includes("\\") &&
        !/^[a-z]:/i.test(value) &&
        !value.split("/").some((x) => x === ".." || x === "."),
      "Unsafe path",
    );
    assert(
      !value.split("/").includes(".git"),
      "Direct .git access is disabled",
      403,
    );
    return value;
  }
  async resolve(id, relative = "", missing = false) {
    this.relative(relative);
    const root = this.root(id);
    let current = root.path;
    const parts = relative.split("/").filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      current = path.join(current, parts[i]);
      try {
        const stat = await fs.lstat(current);
        assert(!stat.isSymbolicLink(), "Symbolic links are not followed", 403);
        if (i < parts.length - 1)
          assert(stat.isDirectory(), "Parent is not a directory");
      } catch (e) {
        if (!(missing && i === parts.length - 1 && e.code === "ENOENT"))
          throw e;
      }
    }
    return current;
  }
  async tree(id, relative = "") {
    const dir = await this.resolve(id, relative);
    const entries = await fs.readdir(dir, { withFileTypes: true });
    return entries
      .filter((x) => !excluded.has(x.name) && !x.isSymbolicLink())
      .map((x) => ({
        name: x.name,
        path: [relative, x.name].filter(Boolean).join("/"),
        directory: x.isDirectory(),
      }))
      .sort(
        (a, b) =>
          Number(b.directory) - Number(a.directory) ||
          a.name.localeCompare(b.name),
      );
  }
  async read(id, relative) {
    const file = await this.resolve(id, relative);
    const stat = await fs.stat(file);
    assert(stat.isFile(), "Not a regular file");
    assert(stat.size <= MAX_FILE, "File exceeds the 2 MiB editor limit", 413);
    const bytes = await fs.readFile(file);
    assert(!bytes.includes(0), "Binary file cannot be opened as text", 415);
    const content = bytes.toString("utf8");
    assert(
      Buffer.from(content).equals(bytes),
      "Only UTF-8 text is supported",
      415,
    );
    return {
      path: relative,
      content,
      revision: hash(bytes),
      size: bytes.length,
    };
  }
  async write(id, relative, content, revision) {
    string(content, "content", MAX_FILE);
    assert(Buffer.byteLength(content) <= MAX_FILE, "File is too large", 413);
    assert(
      revision === null || /^[a-f0-9]{64}$/.test(revision),
      "An expected revision is required",
    );
    assert(relative, "A file path is required");
    return this.locks.run(`${id}:${relative}`, async () => {
      const file = await this.resolve(id, relative, true);
      let current = null;
      try {
        current = await this.read(id, relative);
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
      assert(
        (current?.revision ?? null) === revision,
        "File changed on disk. Reload or compare before saving.",
        409,
      );
      const temp = path.join(
        path.dirname(file),
        `.workbench-${token().slice(0, 12)}.tmp`,
      );
      try {
        const mode = current ? (await fs.stat(file)).mode & 0o777 : 0o600;
        await fs.writeFile(temp, content, { flag: "wx", mode });
        const handle = await fs.open(temp, "r");
        await handle.sync();
        await handle.close();
        await fs.rename(temp, file);
      } finally {
        await fs.rm(temp, { force: true });
      }
      return { revision: hash(content), path: relative };
    });
  }
  async mkdir(id, relative) {
    assert(relative, "Directory path required");
    await fs.mkdir(await this.resolve(id, relative, true));
    return { ok: true };
  }
  async rename(id, from, to) {
    assert(from && to, "Both paths are required");
    return this.locks.run(`tree:${id}`, async () => {
      const source = await this.resolve(id, from),
        dest = await this.resolve(id, to, true);
      try {
        await fs.lstat(dest);
        throw new HttpError(409, "Destination already exists");
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
      }
      await fs.rename(source, dest);
      return { ok: true };
    });
  }
  async trash(id, relative, revision) {
    return this.locks.run(`${id}:${relative}`, async () => {
      const current = await this.read(id, relative);
      assert(current.revision === revision, "File changed on disk", 409);
      const trashId = token();
      this.store.set("trash", trashId, {
        root: id,
        ...current,
        deletedAt: Date.now(),
      });
      await fs.unlink(await this.resolve(id, relative));
      return { trashId };
    });
  }
  async *walk(id, relative = "", matcher, state = { count: 0 }) {
    if (!matcher) {
      matcher = ignore();
      for (const config of [".gitignore", ".workbench/shareignore"]) {
        try {
          matcher.add((await this.read(id, config)).content);
        } catch {}
      }
    }
    for (const entry of await this.tree(id, relative)) {
      if (state.count >= 10000) return;
      if (matcher.ignores(entry.path + (entry.directory ? "/" : ""))) continue;
      state.count++;
      if (entry.directory) yield* this.walk(id, entry.path, matcher, state);
      else yield entry;
    }
  }
  async search(id, query) {
    string(query, "query", 500);
    assert(query.trim(), "Search query is empty");
    const results = [];
    for await (const file of this.walk(id)) {
      try {
        const { content } = await this.read(id, file.path);
        const lines = content.split("\n");
        for (let i = 0; i < lines.length; i++)
          if (lines[i].toLowerCase().includes(query.toLowerCase())) {
            results.push({
              path: file.path,
              line: i + 1,
              text: lines[i].slice(0, 400),
            });
            if (results.length >= 200) return { results, truncated: true };
          }
      } catch {}
    }
    return { results, truncated: false };
  }
  async snapshot(id, selected) {
    assert(
      Array.isArray(selected) && selected.length > 0 && selected.length <= 200,
      "Select 1–200 files",
    );
    const files = [];
    let total = 0;
    for (const relative of [...new Set(selected)]) {
      assert(
        !privatePath(relative),
        `Sensitive path excluded: ${relative}`,
        403,
      );
      const file = await this.read(id, relative);
      total += file.size;
      assert(total <= 1024 * 1024, "Snapshot exceeds 1 MiB", 413);
      const findings = scanSecrets(file.content);
      assert(
        !findings.length,
        `Possible secret in ${relative}: ${findings.join(", ")}`,
        422,
      );
      files.push({
        id: hash(relative).slice(0, 24),
        path: relative,
        text: file.content,
        revision: file.revision,
      });
    }
    return { files, createdAt: Date.now(), hash: hash(JSON.stringify(files)) };
  }
  async apply(id, entries) {
    assert(
      Array.isArray(entries) && entries.length > 0 && entries.length <= 200,
      "Select 1–200 files",
    );
    return this.locks.run(`apply:${id}`, async () => {
      const conflicts = [],
        seen = new Set();
      let bytes = 0;
      for (const entry of entries) {
        this.relative(entry.path);
        assert(
          !privatePath(entry.path),
          "Sensitive paths cannot be applied from shares",
          403,
        );
        assert(!seen.has(entry.path), "Duplicate path");
        seen.add(entry.path);
        string(entry.text, "file text", MAX_FILE);
        bytes += Buffer.byteLength(entry.text);
        assert(bytes <= 1024 * 1024, "Patch exceeds 1 MiB", 413);
        assert(
          entry.baseRevision === null ||
            /^[a-f0-9]{64}$/.test(entry.baseRevision),
          "Expected base revision is required",
        );
        let actual = null;
        try {
          actual = (await this.read(id, entry.path)).revision;
        } catch (e) {
          if (e.code !== "ENOENT") throw e;
        }
        if (actual !== entry.baseRevision)
          conflicts.push({
            path: entry.path,
            expected: entry.baseRevision,
            actual,
          });
      }
      if (conflicts.length) return { applied: [], conflicts };
      const applied = [];
      for (const entry of entries) {
        // Each write re-checks its revision. External writers may race after preflight;
        // report the precise partial result instead of claiming a filesystem transaction.
        try {
          const result = await this.write(
            id,
            entry.path,
            entry.text,
            entry.baseRevision,
          );
          applied.push(result);
        } catch (e) {
          return {
            applied,
            conflicts: [{ path: entry.path, error: e.message }],
          };
        }
      }
      return { applied, conflicts: [] };
    });
  }
}
export function scanSecrets(text) {
  const found = [];
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text))
    found.push("private key");
  if (
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,}|AKIA[A-Z0-9]{16}|sk-(?:proj-)?[A-Za-z0-9_-]{24,})\b/.test(
      text,
    )
  )
    found.push("access token");
  if (
    /(?:password|api[_-]?key|secret|token)\s*[:=]\s*["'][^"'\n]{12,}["']/i.test(
      text,
    )
  )
    found.push("credential assignment");
  return found;
}
