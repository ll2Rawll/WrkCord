import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { API } from "./api";
const range = (r: any) =>
  new monaco.Range(
    r.start.line + 1,
    r.start.character + 1,
    r.end.line + 1,
    r.end.character + 1,
  );
export class LanguageServer {
  ws: WebSocket;
  id = "";
  sequence = 0;
  closed = false;
  pending = new Map<
    number,
    {
      resolve: (x: any) => void;
      reject: (e: any) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  disposables: monaco.IDisposable[] = [];
  models = new Map<
    string,
    { model: monaco.editor.ITextModel; listener: monaco.IDisposable }
  >();
  constructor(
    public api: API,
    public root: any,
    public language: string,
    public executable: string,
    public argv: string[],
    public status: (message: string) => void,
  ) {
    this.ws = api.socket();
  }
  async start() {
    const opened = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Language server connection timed out")),
        10000,
      );
      this.ws.onopen = () =>
        this.ws.send(JSON.stringify({ type: "auth", token: this.api.token }));
      this.ws.onmessage = ({ data }) => {
        const m = JSON.parse(data);
        if (m.type === "ready")
          this.ws.send(
            JSON.stringify({
              type: "lsp.open",
              root: this.root.id,
              executable: this.executable,
              argv: this.argv,
            }),
          );
        if (m.type === "lsp.opened") {
          this.id = m.id;
          clearTimeout(timer);
          resolve();
        }
        if (m.type === "lsp.message") this.receive(m.message);
        if (m.type === "lsp.log") this.status(m.error);
        if (m.type === "error") {
          clearTimeout(timer);
          reject(new Error(m.error));
          this.status(m.error);
        }
      };
      this.ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Language server connection failed"));
      };
      this.ws.onclose = () => {
        clearTimeout(timer);
        if (!this.closed) this.status("Language server disconnected");
        for (const p of this.pending.values()) {
          clearTimeout(p.timer);
          p.reject(new Error("Language server disconnected"));
        }
        this.pending.clear();
      };
    });
    await opened;
    const rootUri = monaco.Uri.file(this.root.path).toString();
    await this.request("initialize", {
      processId: null,
      rootUri,
      workspaceFolders: [{ uri: rootUri, name: this.root.name }],
      capabilities: {
        textDocument: {
          completion: { completionItem: { snippetSupport: true } },
          hover: { contentFormat: ["plaintext", "markdown"] },
          publishDiagnostics: { relatedInformation: false },
        },
        workspace: { configuration: true },
      },
    });
    this.send({ jsonrpc: "2.0", method: "initialized", params: {} });
    const attach = (model: monaco.editor.ITextModel) => {
      if (
        model.getLanguageId() !== this.language ||
        !model.uri.path.startsWith(`/workbench/${this.root.id}/`)
      )
        return;
      const uri = this.uri(model);
      this.send({
        jsonrpc: "2.0",
        method: "textDocument/didOpen",
        params: {
          textDocument: {
            uri,
            languageId: this.language,
            version: model.getVersionId(),
            text: model.getValue(),
          },
        },
      });
      const listener = model.onDidChangeContent(() =>
        this.send({
          jsonrpc: "2.0",
          method: "textDocument/didChange",
          params: {
            textDocument: { uri, version: model.getVersionId() },
            contentChanges: [{ text: model.getValue() }],
          },
        }),
      );
      this.models.set(uri, { model, listener });
    };
    monaco.editor.getModels().forEach(attach);
    this.disposables.push(monaco.editor.onDidCreateModel(attach));
    this.disposables.push(
      monaco.editor.onWillDisposeModel((model) => {
        const uri = this.uri(model);
        if (this.models.has(uri)) {
          this.models.get(uri)!.listener.dispose();
          this.models.delete(uri);
          this.send({
            jsonrpc: "2.0",
            method: "textDocument/didClose",
            params: { textDocument: { uri } },
          });
        }
      }),
    );
    const params = (model: any, position: any) => ({
      textDocument: { uri: this.uri(model) },
      position: {
        line: position.lineNumber - 1,
        character: position.column - 1,
      },
    });
    this.disposables.push(
      monaco.languages.registerHoverProvider(this.language, {
        provideHover: async (model, position) => {
          if (!this.models.has(this.uri(model))) return null;
          const result = await this.request(
            "textDocument/hover",
            params(model, position),
          );
          if (!result) return null;
          const contents = (
            Array.isArray(result.contents) ? result.contents : [result.contents]
          ).map((c: any) => ({
            value: typeof c === "string" ? c : c?.value || "",
            isTrusted: false,
            supportHtml: false,
          }));
          return {
            contents,
            range: result.range ? range(result.range) : undefined,
          };
        },
      }),
    );
    this.disposables.push(
      monaco.languages.registerCompletionItemProvider(this.language, {
        triggerCharacters: ["."],
        provideCompletionItems: async (model, position) => {
          if (!this.models.has(this.uri(model))) return { suggestions: [] };
          const result = await this.request(
            "textDocument/completion",
            params(model, position),
          );
          const word = model.getWordUntilPosition(position);
          return {
            suggestions: (Array.isArray(result) ? result : result?.items || [])
              .slice(0, 200)
              .map((item: any) => ({
                label: item.label,
                kind: monaco.languages.CompletionItemKind.Text,
                detail: item.detail,
                insertText:
                  item.textEdit?.newText || item.insertText || item.label,
                insertTextRules:
                  item.insertTextFormat === 2
                    ? monaco.languages.CompletionItemInsertTextRule
                        .InsertAsSnippet
                    : undefined,
                range: item.textEdit?.range
                  ? range(item.textEdit.range)
                  : new monaco.Range(
                      position.lineNumber,
                      word.startColumn,
                      position.lineNumber,
                      word.endColumn,
                    ),
              })),
          };
        },
      }),
    );
    this.disposables.push(
      monaco.languages.registerDocumentFormattingEditProvider(this.language, {
        provideDocumentFormattingEdits: async (model, options) => {
          if (!this.models.has(this.uri(model))) return [];
          const edits = await this.request("textDocument/formatting", {
            textDocument: { uri: this.uri(model) },
            options: {
              tabSize: options.tabSize,
              insertSpaces: options.insertSpaces,
            },
          });
          return (edits || []).map((edit: any) => ({
            range: range(edit.range),
            text: edit.newText,
          }));
        },
      }),
    );
    this.status(`Language server connected for ${this.language}`);
  }
  uri(model: monaco.editor.ITextModel) {
    const relative = model.uri.path.replace(`/workbench/${this.root.id}/`, "");
    return monaco.Uri.file(`${this.root.path}/${relative}`).toString();
  }
  send(message: any) {
    if (this.ws.readyState === 1)
      this.ws.send(JSON.stringify({ type: "lsp.send", id: this.id, message }));
  }
  request(method: string, params: any): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = ++this.sequence,
        timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new Error(`Language request timed out: ${method}`));
        }, 10000);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ jsonrpc: "2.0", id, method, params });
    });
  }
  receive(message: any) {
    if (message.id !== undefined && !message.method) {
      const entry = this.pending.get(message.id);
      if (entry) {
        clearTimeout(entry.timer);
        this.pending.delete(message.id);
        message.error
          ? entry.reject(new Error(message.error.message))
          : entry.resolve(message.result);
      }
      return;
    }
    if (message.method === "textDocument/publishDiagnostics") {
      const model = this.models.get(message.params.uri)?.model;
      if (model)
        monaco.editor.setModelMarkers(
          model,
          "workbench-lsp",
          (message.params.diagnostics || []).slice(0, 500).map((d: any) => ({
            startLineNumber: d.range.start.line + 1,
            startColumn: d.range.start.character + 1,
            endLineNumber: d.range.end.line + 1,
            endColumn: d.range.end.character + 1,
            message: d.message,
            severity:
              d.severity === 1
                ? monaco.MarkerSeverity.Error
                : d.severity === 2
                  ? monaco.MarkerSeverity.Warning
                  : monaco.MarkerSeverity.Info,
          })),
        );
    }
    if (message.id !== undefined && message.method) {
      if (message.method === "workspace/configuration")
        this.send({
          jsonrpc: "2.0",
          id: message.id,
          result: (message.params.items || []).map(() => ({})),
        });
      else
        this.send({
          jsonrpc: "2.0",
          id: message.id,
          error: { code: -32601, message: "Client capability not supported" },
        });
    }
  }
  close() {
    this.closed = true;
    for (const d of this.disposables) d.dispose();
    for (const { model, listener } of this.models.values()) {
      listener.dispose();
      monaco.editor.setModelMarkers(model, "workbench-lsp", []);
    }
    this.models.clear();
    this.ws.close();
  }
}
