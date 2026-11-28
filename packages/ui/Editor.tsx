import React, { useEffect, useRef } from "react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/language/typescript/monaco.contribution";
import "monaco-editor/esm/vs/language/json/monaco.contribution";
import "monaco-editor/esm/vs/language/css/monaco.contribution";
import "monaco-editor/esm/vs/language/html/monaco.contribution";
import "monaco-editor/esm/vs/basic-languages/monaco.contribution";
import { MonacoBinding } from "y-monaco";
import type * as Y from "yjs";
// @ts-ignore Build-time virtual module: worker code is bundled, never fetched remotely.
import workers from "workbench:workers";

const workerUrls = new Map<string, string>();
(globalThis as any).MonacoEnvironment = {
  getWorker(_id: string, label: string) {
    const kind = ["typescript", "javascript"].includes(label)
      ? "ts"
      : ["json", "css", "html"].includes(label)
        ? label
        : "editor";
    if (!workerUrls.has(kind))
      workerUrls.set(
        kind,
        URL.createObjectURL(
          new Blob([workers[kind]], { type: "text/javascript" }),
        ),
      );
    return new Worker(workerUrls.get(kind)!);
  },
};
monaco.editor.defineTheme("workbench", {
  base: "vs-dark",
  inherit: true,
  rules: [],
  colors: {
    "editor.background": "#151922",
    "editor.foreground": "#dce3ee",
    "editorLineNumber.foreground": "#667188",
    "editorCursor.foreground": "#a99aff",
    "editor.selectionBackground": "#7363b644",
    "editor.lineHighlightBackground": "#ffffff05",
  },
});
monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
  target: monaco.languages.typescript.ScriptTarget.ES2020,
  allowNonTsExtensions: true,
  allowJs: true,
  jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
  moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
  esModuleInterop: true,
  strict: true,
});
const models = new Map<string, monaco.editor.ITextModel>();
export function language(path: string) {
  const ext = path.split(".").pop()?.toLowerCase();
  return (
    (
      {
        ts: "typescript",
        tsx: "typescript",
        js: "javascript",
        jsx: "javascript",
        json: "json",
        css: "css",
        html: "html",
        md: "markdown",
        py: "python",
        rs: "rust",
        go: "go",
        sh: "shell",
        yml: "yaml",
        yaml: "yaml",
        sql: "sql",
        java: "java",
        xml: "xml",
        txt: "plaintext",
      } as any
    )[ext || ""] || "plaintext"
  );
}
export function releaseModel(id: string) {
  models.get(id)?.dispose();
  models.delete(id);
}
export type EditorHandle = {
  selection: () => string;
  position: () => any;
  go: (position: any) => void;
  format: () => void;
  command: (id: string) => void;
};
export function Editor({
  id,
  path,
  text,
  onChange,
  onPosition,
  onMarkers,
  readOnly,
  document,
  handle,
  cursors = [],
}: {
  id: string;
  path: string;
  text: string;
  onChange: (text: string) => void;
  onPosition: (pos: any) => void;
  onMarkers: (markers: any[]) => void;
  readOnly: boolean;
  document?: Y.Doc;
  handle: React.MutableRefObject<EditorHandle | null>;
  cursors?: any[];
}) {
  const host = useRef<HTMLDivElement>(null),
    callbacks = useRef({ onChange, onPosition, onMarkers });
  callbacks.current = { onChange, onPosition, onMarkers };
  const decorations = useRef<monaco.editor.IEditorDecorationsCollection | null>(
    null,
  );
  useEffect(() => {
    let model = models.get(id);
    if (!model) {
      const workspace = id.startsWith("session:")
        ? id.split(":").slice(0, 2).join("-")
        : id.includes(":")
          ? id.split(":")[0]
          : id;
      model = monaco.editor.createModel(
        text,
        language(path),
        monaco.Uri.from({
          scheme: "file",
          path: `/workbench/${workspace}/${path}`,
        }),
      );
      models.set(id, model);
    }
    const editor = monaco.editor.create(host.current!, {
      model,
      theme: "workbench",
      automaticLayout: true,
      fontSize: 13,
      fontFamily: '"SFMono-Regular", Consolas, "Liberation Mono", monospace',
      fontLigatures: false,
      minimap: { enabled: false },
      padding: { top: 18 },
      scrollBeyondLastLine: false,
      readOnly,
      renderWhitespace: "selection",
      smoothScrolling: false,
      accessibilitySupport: "auto",
      ariaLabel: `Code editor: ${path}`,
      tabSize: 2,
    });
    const binding = document
      ? new MonacoBinding(document.getText("text"), model, new Set([editor]))
      : undefined;
    decorations.current = editor.createDecorationsCollection();
    const change = model.onDidChangeContent(() =>
      callbacks.current.onChange(model!.getValue()),
    );
    const position = editor.onDidChangeCursorPosition((e) =>
      callbacks.current.onPosition(e.position),
    );
    const markers = monaco.editor.onDidChangeMarkers(() =>
      callbacks.current.onMarkers(
        monaco.editor.getModelMarkers({ resource: model!.uri }),
      ),
    );
    handle.current = {
      selection: () => model!.getValueInRange(editor.getSelection()!),
      position: () => editor.getPosition(),
      go: (p) => {
        editor.setPosition(p);
        editor.revealPositionInCenter(p);
      },
      format: () => {
        void editor.getAction("editor.action.formatDocument")?.run();
      },
      command: (command) => {
        void editor.getAction(command)?.run();
      },
    };
    return () => {
      handle.current = null;
      decorations.current = null;
      change.dispose();
      position.dispose();
      markers.dispose();
      binding?.destroy();
      editor.dispose();
    };
  }, [id, readOnly, document]);
  useEffect(() => {
    const model = models.get(id);
    if (model && !document && model.getValue() !== text) model.setValue(text);
  }, [text, id, document]);
  useEffect(() => {
    const model = models.get(id);
    if (!model) return;
    decorations.current?.set(
      cursors.map((c) => {
        const p = model.validatePosition(c.position);
        return {
          range: new monaco.Range(
            p.lineNumber,
            p.column,
            p.lineNumber,
            p.column,
          ),
          options: {
            beforeContentClassName: "remote-cursor",
            after: {
              content: ` ${c.name}`,
              inlineClassName: "remote-cursor-label",
            },
            stickiness:
              monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
          },
        };
      }),
    );
  }, [cursors, id]);
  return <div className="editor-host" ref={host} />;
}
export function Diff({
  before,
  after,
  path,
}: {
  before: string;
  after: string;
  path: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const original = monaco.editor.createModel(before, language(path)),
      modified = monaco.editor.createModel(after, language(path));
    const editor = monaco.editor.createDiffEditor(host.current!, {
      theme: "workbench",
      automaticLayout: true,
      readOnly: true,
      renderSideBySide: true,
    });
    editor.setModel({ original, modified });
    return () => {
      editor.dispose();
      original.dispose();
      modified.dispose();
    };
  }, [before, after, path]);
  return <div className="diff-host" ref={host} />;
}
