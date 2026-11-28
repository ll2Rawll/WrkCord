import { assert, string, token } from "../../packages/shared/http.mjs";
import { launch, terminate } from "./processes.mjs";

/** Bounded Content-Length framing shared by stdio language-server adapters. */
export class JsonRpcProcess {
  buffer = Buffer.alloc(0);
  constructor(executable, argv, options, onMessage, onError) {
    this.child = launch(executable, argv, options);
    this.child.stdout.on("data", (chunk) => {
      try {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        assert(
          this.buffer.length <= 4 * 1024 * 1024,
          "Language server output limit exceeded",
        );
        while (true) {
          const end = this.buffer.indexOf("\r\n\r\n");
          if (end < 0) break;
          const header = this.buffer.subarray(0, end).toString();
          const match = header.match(/(?:^|\r\n)Content-Length:\s*(\d+)/i);
          assert(match, "Invalid language server framing");
          const length = Number(match[1]);
          assert(
            length <= 2 * 1024 * 1024,
            "Language server message is too large",
          );
          if (this.buffer.length < end + 4 + length) break;
          const message = JSON.parse(
            this.buffer.subarray(end + 4, end + 4 + length).toString(),
          );
          this.buffer = this.buffer.subarray(end + 4 + length);
          onMessage(message);
        }
      } catch (e) {
        onError(e.message);
        this.close();
      }
    });
    this.child.stderr.on("data", (chunk) =>
      onError(chunk.toString().slice(0, 2000)),
    );
    this.child.on("error", (e) => onError(e.message));
  }
  send(message) {
    const body = Buffer.from(JSON.stringify(message));
    assert(body.length <= 2 * 1024 * 1024, "Language request is too large");
    if (!this.child.stdin.destroyed)
      this.child.stdin.write(
        Buffer.concat([
          Buffer.from(`Content-Length: ${body.length}\r\n\r\n`),
          body,
        ]),
      );
  }
  close() {
    terminate(this.child);
  }
}
export function startLanguageServer(files, body, notify) {
  string(body.executable, "language server executable", 500);
  assert(
    body.executable && !body.executable.startsWith("-"),
    "Invalid executable",
  );
  const argv = body.argv || [];
  assert(Array.isArray(argv) && argv.length <= 50, "Invalid arguments");
  argv.forEach((x) => string(x, "argument", 2000));
  const id = token().slice(0, 16),
    root = files.root(body.root);
  const process = new JsonRpcProcess(
    body.executable,
    argv,
    { cwd: root.path, env: globalThis.process.env },
    (message) => notify({ type: "lsp.message", id, message }),
    (error) => notify({ type: "lsp.log", id, error }),
  );
  return { id, root: body.root, process };
}
