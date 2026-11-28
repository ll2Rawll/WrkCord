import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import path from "node:path";
import { fixture, eventually } from "./helpers.mjs";

test("real Docker run uses a frozen snapshot with no network, inherited secret, or capabilities", async (t) => {
  const f = await fixture(t);
  await fs.writeFile(
    path.join(f.project, "probe.mjs"),
    `import fs from 'node:fs';\nimport assert from 'node:assert/strict';\nassert.equal(process.env.WORKBENCH_TEST_SECRET,undefined);\nassert.deepEqual(fs.readdirSync('/sys/class/net'),['lo']);\nassert.match(fs.readFileSync('/proc/self/status','utf8'),/CapEff:\\s+0+\\n/);\nassert.throws(()=>fs.writeFileSync('/forbidden.txt','no'));\nfs.writeFileSync('/tmp/allowed.txt','yes');\nconsole.log('ISOLATION_OK');\n`,
  );
  process.env.WORKBENCH_TEST_SECRET = "must-not-enter-container";
  t.after(() => delete process.env.WORKBENCH_TEST_SECRET);
  const snapshot = await f.request("/api/snapshot", {
    root: f.root,
    paths: ["probe.mjs"],
  });
  // Isolated execution does not require granting local project trust.
  const started = await f.request("/api/run", {
    root: f.root,
    mode: "isolated",
    executable: "node",
    argv: ["probe.mjs"],
    paths: ["probe.mjs"],
    image: "node:22-alpine",
    timeout: 20000,
  });
  assert.ok(started.id);
  const result = await eventually(async () => {
    const run = (await f.request("/api/runs")).runs.find(
      (x) => x.id === started.id,
    );
    return ["passed", "failed", "cancelled"].includes(run.status) ? run : null;
  }, 25000);
  assert.equal(result.status, "passed", result.log);
  assert.match(result.log, /ISOLATION_OK/);
  assert.equal(result.liveWorkingTree, false);
  assert.equal(result.checkpoint, snapshot.hash);
});
