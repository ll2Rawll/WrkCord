import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import path from "node:path";
import { fixture, socket } from "./helpers.mjs";

test("LSP subprocess requires trust, handles fragmented framing, and stays private to its socket", async (t) => {
  const f = await fixture(t);
  const script = path.join(f.directory, "language.mjs");
  await fs.writeFile(
    script,
    `let buffer=Buffer.alloc(0);process.stdin.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);while(true){const end=buffer.indexOf('\\r\\n\\r\\n');if(end<0)return;const length=Number(buffer.subarray(0,end).toString().match(/Content-Length: (\\d+)/)[1]);if(buffer.length<end+4+length)return;const message=JSON.parse(buffer.subarray(end+4,end+4+length));buffer=buffer.subarray(end+4+length);const body=JSON.stringify({jsonrpc:'2.0',id:message.id,result:{capabilities:{hoverProvider:true}}});const frame=Buffer.from('Content-Length: '+Buffer.byteLength(body)+'\\r\\n\\r\\n'+body);process.stdout.write(frame.subarray(0,7));setTimeout(()=>process.stdout.write(frame.subarray(7)),10);}});`,
  );
  const client = await socket(f.base, f.credential);
  t.after(() => client.close());
  await client.next((m) => m.type === "ready");
  client.send({
    type: "lsp.open",
    root: f.root,
    executable: process.execPath,
    argv: [script],
  });
  assert.match((await client.next((m) => m.type === "error")).error, /Trust/);
  await f.request("/api/trust", { root: f.root, trusted: true });
  client.send({
    type: "lsp.open",
    root: f.root,
    executable: process.execPath,
    argv: [script],
  });
  const opened = await client.next((m) => m.type === "lsp.opened");
  client.send({
    type: "lsp.send",
    id: opened.id,
    message: { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
  });
  const reply = await client.next((m) => m.type === "lsp.message");
  assert.equal(reply.message.result.capabilities.hoverProvider, true);
  const second = await socket(f.base, f.credential);
  t.after(() => second.close());
  await second.next((m) => m.type === "ready");
  second.send({
    type: "lsp.send",
    id: opened.id,
    message: { id: 2, method: "shutdown" },
  });
  assert.match(
    (await second.next((m) => m.type === "error")).error,
    /Unknown language server/,
  );
});
