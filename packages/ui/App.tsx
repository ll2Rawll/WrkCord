import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  API,
  validServer,
  clipboard,
  recover,
  persist,
  download,
  uid,
} from "./api";
import {
  Editor,
  Diff,
  releaseModel,
  language,
  type EditorHandle,
} from "./Editor";
import { Terminal } from "./Terminal";
import { Collaboration } from "./collaboration";
import { LanguageServer } from "./language-server";
import "./style.css";

type Tab = {
  id: string;
  path: string;
  text: string;
  saved: string;
  revision: string | null;
  root?: string;
  source: "local" | "scratch" | "session" | "artifact";
  fileId?: string;
  external?: boolean;
};
type Root = { id: string; name: string; path: string; trusted: boolean };
type Modal = {
  type: string;
  title?: string;
  value?: string;
  submit?: (value: string) => Promise<void> | void;
  data?: any;
} | null;
const greeting = `/**\n * Welcome to WrkCord.\n *\n * Pair a local companion to open a project, or start here.\n * Scratchpads are recovered on this device.\n * Nothing is shared until you choose Share.\n */\n\nexport function greet(name: string): string {\n  return \`Hello, \${name}!\`;\n}\n\nconsole.log(greet("wrkcord"));\n`;
const initial: Tab = {
  id: "welcome",
  path: "welcome.ts",
  text: greeting,
  saved: greeting,
  revision: null,
  source: "scratch",
};
function Button({ children, onClick, title, disabled, className = "" }: any) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      className={className}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function Dialog({
  title,
  children,
  onClose,
  onSubmit,
  submit = "Continue",
  wide = false,
}: any) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current
      ?.querySelector<HTMLElement>("input,textarea,select,button")
      ?.focus();
    return () => previous?.focus();
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`dialog ${wide ? "wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "Tab") {
            const items = [
              ...ref.current!.querySelectorAll<HTMLElement>(
                'button:not([disabled]), input, textarea, select, [tabindex="0"]',
              ),
            ];
            if (e.shiftKey && document.activeElement === items[0]) {
              e.preventDefault();
              items.at(-1)?.focus();
            } else if (!e.shiftKey && document.activeElement === items.at(-1)) {
              e.preventDefault();
              items[0]?.focus();
            }
          }
        }}
      >
        <div className="dialog-title">
          <h2>{title}</h2>
          <Button onClick={onClose} title="Close dialog">
            ×
          </Button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit?.(Object.fromEntries(new FormData(e.currentTarget)));
          }}
        >
          {children}
          {onSubmit && (
            <div className="dialog-actions">
              <Button onClick={onClose}>Cancel</Button>
              <button className="primary" type="submit">
                {submit}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
function Field({
  label,
  name,
  value,
  placeholder,
  type = "text",
  required = false,
}: any) {
  return (
    <label className="field">
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value}
        placeholder={placeholder}
        required={required}
        autoComplete="off"
      />
    </label>
  );
}
const formatTime = (time: number) =>
  new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function App() {
  const [api, setAPI] = useState<API | null>(null),
    [roots, setRoots] = useState<Root[]>([]),
    [root, setRoot] = useState("");
  const [tabs, setTabs] = useState<Tab[]>([initial]),
    [activeId, setActiveId] = useState("welcome"),
    [tree, setTree] = useState<Record<string, any[]>>({}),
    [expanded, setExpanded] = useState<Set<string>>(new Set([""]));
  const [section, setSection] = useState("explorer"),
    [bottom, setBottom] = useState("problems"),
    [mode, setMode] = useState("work"),
    [modal, setModal] = useState<Modal>(null);
  const [message, setMessage] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [hydrated, setHydrated] = useState(false);
  const [query, setQuery] = useState(""),
    [search, setSearch] = useState<any[]>([]),
    [markers, setMarkers] = useState<any[]>([]),
    [position, setPosition] = useState({ lineNumber: 1, column: 1 });
  const [git, setGit] = useState<any>(null),
    [runs, setRuns] = useState<any[]>([]),
    [notes, setNotes] = useState({ text: "", tasks: [] as any[] });
  const [relayURL, setRelayURL] = useState("http://127.0.0.1:38474"),
    [relayKey, setRelayKey] = useState(""),
    [session, setSession] = useState<any>(null),
    [connection, setConnection] = useState("offline"),
    [pending, setPending] = useState(false),
    [presence, setPresence] = useState<Record<string, any>>({}),
    [follow, setFollow] = useState("");
  const [shares, setShares] = useState<any[]>([]);
  const [debug, setDebug] = useState<any>(null);
  const [shareResult, setShareResult] = useState(""),
    [output, setOutput] = useState(""),
    [diff, setDiff] = useState<any>(null),
    [preview, setPreview] = useState("");
  const languageServer = useRef<LanguageServer | null>(null),
    companionSocket = useRef<WebSocket | null>(null);
  const editor = useRef<EditorHandle | null>(null),
    collaboration = useRef<Collaboration | null>(null),
    tabsRef = useRef(tabs),
    followRef = useRef(follow),
    eventRef = useRef<(m: any) => void>(() => {});
  tabsRef.current = tabs;
  followRef.current = follow;
  const active = tabs.find((t) => t.id === activeId),
    project = roots.find((r) => r.id === root);
  const notify = (text: string) => {
    setMessage(text);
    setError("");
  };
  const work = async (fn: () => Promise<any>) => {
    setBusy(true);
    setError("");
    try {
      return await fn();
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setBusy(false);
    }
  };
  const ask = (
    title: string,
    value: string,
    submit: (value: string) => Promise<void> | void,
  ) => setModal({ type: "prompt", title, value, submit });
  const activate = (tab: Tab) => {
    setTabs((current) => {
      if (current.some((t) => t.id === tab.id)) return current;
      return [...current, tab];
    });
    setActiveId(tab.id);
    setDiff(null);
  };
  const scratch = (path = "untitled.ts", text = "") =>
    activate({
      id: uid(),
      path,
      text,
      saved: "",
      revision: null,
      source: "scratch",
    });
  const refreshTree = async (dir = "") => {
    if (api && root) {
      const result = await api.call(
        `/api/tree?root=${root}&path=${encodeURIComponent(dir)}`,
      );
      setTree((t) => ({ ...t, [dir]: result.entries }));
    }
  };
  const open = async (path: string, line?: number) => {
    if (!api || !root) return;
    const id = `${root}:${path}`,
      existing = tabsRef.current.find((t) => t.id === id);
    if (existing) {
      setActiveId(id);
      setDiff(null);
    } else {
      if (tabsRef.current.length >= 24)
        throw new Error("Close a tab before opening more than 24 files");
      const file = await api.call(
        `/api/file?root=${root}&path=${encodeURIComponent(path)}`,
      );
      activate({
        id,
        path,
        text: file.content,
        saved: file.content,
        revision: file.revision,
        root,
        source: "local",
      });
    }
    if (line)
      setTimeout(
        () => editor.current?.go({ lineNumber: line, column: 1 }),
        100,
      );
  };
  const openSession = (file: any) => {
    activate({
      id: `session:${session?.id || "current"}:${file.id}`,
      path: file.path,
      text: file.text || "",
      saved: file.text || "",
      revision: null,
      source: "session",
      fileId: file.id,
    });
  };
  const save = async () => {
    const tab = tabsRef.current.find((t) => t.id === activeId);
    if (!tab) return;
    if (tab.source === "session") {
      notify(
        "Session edits synchronize separately. Create a checkpoint to preserve a named revision.",
      );
      return;
    }
    if (tab.source !== "local") {
      download(tab.path, tab.text);
      notify("Downloaded a copy");
      return;
    }
    if (!api) throw new Error("Reconnect the companion before saving");
    const result = await api.call("/api/file", {
      root: tab.root,
      path: tab.path,
      content: tab.text,
      revision: tab.revision,
    });
    setTabs((current) =>
      current.map((t) =>
        t.id === tab.id
          ? {
              ...t,
              saved: tab.text,
              revision: result.revision,
              external: false,
            }
          : t,
      ),
    );
    await api.call("/api/draft", { id: tab.id, remove: true });
    notify(`Saved ${tab.path}`);
  };
  const update = (text: string) => {
    setTabs((current) =>
      current.map((t) => (t.id === activeId ? { ...t, text } : t)),
    );
  };
  const closeTab = (tab: Tab) => {
    const finish = () => {
      releaseModel(tab.id);
      setTabs((current) => current.filter((t) => t.id !== tab.id));
      if (activeId === tab.id)
        setActiveId(tabs.find((t) => t.id !== tab.id)?.id || "");
    };
    if (tab.text !== tab.saved && ["local", "scratch"].includes(tab.source))
      setModal({ type: "confirm-close", data: { tab, finish } });
    else finish();
  };
  const refreshGit = async () => {
    if (api && root) setGit(await api.call(`/api/git/status?root=${root}`));
  };
  const gitAction = (action: string, extra: any = {}) =>
    work(async () => {
      if (
        tabs.some((t) => t.root === root && t.text !== t.saved) &&
        ["branch", "pull", "stash"].includes(action)
      )
        throw new Error(
          "Save or close dirty files before changing the working tree",
        );
      const result = await api!.call("/api/git", { root, action, ...extra });
      setGit(result);
      setOutput(result.output || "");
      notify(`Git ${action} completed`);
    });
  const shareFiles = () => {
    const local = tabs.filter(
      (t) => t.source !== "artifact" && (t.root === root || t.id === activeId),
    );
    return local.map((t) => ({
      id: t.fileId || t.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60),
      path: t.path,
      text: t.text,
      revision: t.revision,
    }));
  };
  const sessionAPI = () => {
    if (!collaboration.current) throw new Error("Join a session first");
    return collaboration.current.api;
  };
  const startSession = (url: string, result: any) => {
    // Keep prior room buffers private rather than rebinding them to new room IDs.
    const old = collaboration.current;
    const privateCopies = new Map(
      tabsRef.current
        .filter((t) => t.source === "session")
        .map((t) => [
          t.id,
          old?.doc(t.fileId!).getText("text").toString() ?? t.text,
        ]),
    );
    setTabs((current) =>
      current.map((t) =>
        privateCopies.has(t.id)
          ? { ...t, source: "scratch", text: privateCopies.get(t.id)! }
          : t,
      ),
    );
    collaboration.current?.close();
    setSession(result);
    setConnection("connecting");
    setPresence({});
    setFollow("");
    setSection("session");
    setMode("session");
    const client = new Collaboration(new API(url, result.token), (m) =>
      eventRef.current(m),
    );
    collaboration.current = client;
    client.connect();
    if (result.files?.length) {
      const file = result.files[0];
      activate({
        id: `session:${result.id}:${file.id}`,
        path: file.path,
        text: file.text,
        saved: file.text,
        revision: null,
        source: "session",
        fileId: file.id,
      });
    }
  };
  eventRef.current = (m: any) => {
    if (m.type === "connection") setConnection(m.status);
    if (m.type === "sync-status") setPending(m.pending);
    if (m.type === "ready") setSession((s: any) => ({ ...s, ...m }));
    if (m.type === "members")
      setSession((s: any) => ({ ...s, members: m.members }));
    if (m.type === "permissions")
      setSession((s: any) => ({ ...s, role: m.role }));
    if (m.type === "error") setError(m.error);
    if (m.type === "comment")
      setSession((s: any) => ({
        ...s,
        comments: [
          ...(s?.comments || []).filter((c: any) => c.id !== m.comment.id),
          m.comment,
        ],
      }));
    if (m.type === "checkpoint")
      setSession((s: any) => ({
        ...s,
        checkpoints: [...(s?.checkpoints || []), m.checkpoint],
      }));
    if (m.type === "presence.left")
      setPresence((p) => {
        const next = { ...p };
        delete next[m.actor];
        return next;
      });
    if (m.type === "presence") {
      setPresence((p) => ({ ...p, [m.actor]: m }));
      if (followRef.current === m.actor) {
        const tab = tabsRef.current.find(
          (t) => t.source === "session" && t.fileId === m.fileId,
        );
        if (tab) setActiveId(tab.id);
        else {
          const file = session?.files?.find((f: any) => f.id === m.fileId);
          if (file) openSession(file);
        }
        setTimeout(() => editor.current?.go(m.position), 50);
      }
    }
  };
  useEffect(() => {
    recover().then((saved) => {
      if (saved?.tabs?.length) {
        const recovered = saved.tabs
          .filter(
            (t: any) =>
              typeof t.text === "string" &&
              typeof t.path === "string" &&
              ["local", "scratch"].includes(t.source),
          )
          .slice(0, 24);
        if (recovered.length) {
          setTabs(recovered);
          setActiveId(recovered[0].id);
          notify(
            "Recovered your local editor buffers. Reconnect before saving.",
          );
        }
      }
      setHydrated(true);
    });
    const openDeepLink = () => {
      const params = new URLSearchParams(location.hash.slice(1));
      if (params.has("join"))
        setModal({
          type: "join",
          data: { url: location.origin, code: params.get("join") },
        });
      if (params.has("artifact"))
        void work(async () => {
          const result = await new API(
            location.origin,
            params.get("access") || "",
          ).call(
            `/api/artifact?id=${encodeURIComponent(params.get("artifact")!)}`,
          );
          for (const file of result.files)
            activate({
              id: uid(),
              path: file.path,
              text: file.text,
              saved: file.text,
              revision: null,
              source: "artifact",
            });
          notify(`Opened ${result.title}`);
        });
      if (location.hash) history.replaceState(null, "", location.pathname);
    };
    openDeepLink();
    window.addEventListener("hashchange", openDeepLink);
    const incoming = (event: MessageEvent) => {
      if (
        event.source === window.parent &&
        event.data?.workbench &&
        event.data.type === "import"
      )
        scratch(
          event.data.path || "message.ts",
          String(event.data.text || "").slice(0, 100000),
        );
    };
    window.addEventListener("message", incoming);
    return () => {
      window.removeEventListener("message", incoming);
      window.removeEventListener("hashchange", openDeepLink);
      collaboration.current?.close();
      languageServer.current?.close();
    };
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      persist({
        tabs: tabs
          .filter((t) => t.source !== "artifact")
          .map((t) =>
            t.source === "session"
              ? {
                  ...t,
                  id: `recovery:${t.id}`,
                  source: "scratch",
                  text:
                    collaboration.current
                      ?.doc(t.fileId!)
                      .getText("text")
                      .toString() || t.text,
                }
              : t,
          )
          .slice(0, 24),
      });
      if (api)
        for (const t of tabs)
          if (t.source === "local" && t.text !== t.saved)
            void api
              .call("/api/draft", {
                id: t.id,
                root: t.root,
                path: t.path,
                content: t.text,
                revision: t.revision,
              })
              .catch(() => {});
    }, 650);
    return () => clearTimeout(timer);
  }, [tabs, api, hydrated]);
  useEffect(() => {
    setTree({});
    setExpanded(new Set([""]));
    setGit(null);
    if (api && root)
      void work(async () => {
        await refreshTree();
        setNotes(await api.call(`/api/notes?root=${root}`));
      });
  }, [api, root]);
  useEffect(() => {
    if (section === "git" && api && project?.trusted) void work(refreshGit);
  }, [section, api, root, project?.trusted]);
  useEffect(() => {
    if (!api) return;
    const ws = api.socket();
    companionSocket.current = ws;
    ws.onopen = () =>
      ws.send(JSON.stringify({ type: "auth", token: api.token }));
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.type === "ready")
        ws.send(
          JSON.stringify({
            type: "files.watch",
            files: tabsRef.current
              .filter((t) => t.source === "local")
              .map((t) => ({ root: t.root, path: t.path })),
          }),
        );
      if (m.type === "file.changed")
        setTabs((current) =>
          current.map((t) =>
            t.root === m.root && t.path === m.path
              ? { ...t, external: t.revision !== m.revision }
              : t,
          ),
        );
      if (m.type === "debug") setDebug(m.session);
      if (m.type === "run")
        setRuns((current) =>
          [m.run, ...current.filter((x) => x.id !== m.run.id)].slice(0, 30),
        );
    };
    ws.onerror = () => {};
    void api
      .call("/api/runs")
      .then((x) => setRuns(x.runs))
      .catch(() => {});
    return () => ws.close();
  }, [api]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void work(save);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
        e.preventDefault();
        setModal({ type: "palette" });
      }
      if (e.key === "Escape" && follow) setFollow("");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [activeId, api, follow]);
  useEffect(() => {
    const listener = (e: BeforeUnloadEvent) => {
      if (
        tabsRef.current.some((t) => t.text !== t.saved && t.source === "local")
      )
        e.preventDefault();
    };
    window.addEventListener("beforeunload", listener);
    return () => window.removeEventListener("beforeunload", listener);
  }, []);
  const treeNodes = (directory = "", depth = 0): React.ReactNode =>
    (tree[directory] || []).map((entry) => (
      <React.Fragment key={entry.path}>
        <button
          className={`file-row ${active?.path === entry.path ? "selected" : ""}`}
          style={{ paddingLeft: 12 + depth * 14 }}
          onClick={() =>
            void work(async () => {
              if (entry.directory) {
                if (!tree[entry.path]) await refreshTree(entry.path);
                setExpanded((current) => {
                  const next = new Set(current);
                  next.has(entry.path)
                    ? next.delete(entry.path)
                    : next.add(entry.path);
                  return next;
                });
              } else await open(entry.path);
            })
          }
        >
          <span className={entry.directory ? "folder-icon" : "file-icon"}>
            {entry.directory ? (expanded.has(entry.path) ? "▾" : "▸") : "◇"}
          </span>
          <span>{entry.name}</span>
        </button>
        {entry.directory &&
          expanded.has(entry.path) &&
          treeNodes(entry.path, depth + 1)}
      </React.Fragment>
    ));
  useEffect(() => {
    const ws = companionSocket.current;
    if (ws?.readyState === 1)
      ws.send(
        JSON.stringify({
          type: "files.watch",
          files: tabs
            .filter((t) => t.source === "local")
            .map((t) => ({ root: t.root, path: t.path })),
        }),
      );
  }, [tabs.map((t) => (t.source === "local" ? t.id + t.path : "")).join("|")]);
  const trust = () => setModal({ type: "trust" });
  const commands = [
    ["New scratchpad", () => scratch()],
    ["Save active file", () => void work(save)],
    ["Format document", () => editor.current?.format()],
    [
      "Find references",
      () => editor.current?.command("editor.action.referenceSearch.trigger"),
    ],
    ["Rename symbol", () => editor.current?.command("editor.action.rename")],
    ["Connect companion", () => setModal({ type: "connect" })],
    ["Share code", () => setModal({ type: "share" })],
    ["Create live session", () => setModal({ type: "session" })],
    ["Join live session", () => setModal({ type: "join" })],
    ["Run task", () => setModal({ type: "run" })],
    ["Project notes", () => setSection("notes")],
    [
      "Recover deleted files",
      () =>
        void work(async () =>
          setModal({ type: "trash", data: await api!.call("/api/trash") }),
        ),
    ],
  ] as [string, () => void][];

  return (
    <div className={`app mode-${mode}`}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">W</span>
          <strong>WrkCord</strong>
          <span className="alpha">ALPHA</span>
        </div>
        <div className="project-picker">
          {roots.length ? (
            <select
              aria-label="Project"
              value={root}
              onChange={(e) => setRoot(e.target.value)}
            >
              {roots.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="muted">Local-first workspace</span>
          )}
          {git?.branch && <span className="branch">⑂ {git.branch}</span>}
        </div>
        <Button
          className="command-button"
          onClick={() => setModal({ type: "palette" })}
        >
          ⌕ <span>Search commands</span>
          <kbd>⌘/Ctrl P</kbd>
        </Button>
        <div className="top-actions">
          <Button
            title="Connect companion"
            onClick={() => setModal({ type: "connect" })}
          >
            <span className={`dot ${api ? "green" : ""}`} />
            {api ? "Connected" : "Connect"}
          </Button>
          <Button
            onClick={() => setModal({ type: "share" })}
            disabled={!active}
          >
            ↗ Share
          </Button>
          <Button
            className="primary"
            onClick={() => setModal({ type: "run" })}
            disabled={!api}
          >
            ▷ Run
          </Button>
          {window.parent !== window && (
            <Button
              title="Return to Discord chat"
              onClick={() =>
                window.parent.postMessage(
                  { workbench: true, type: "minimize" },
                  "*",
                )
              }
            >
              ↙
            </Button>
          )}
        </div>
      </header>
      <div className="workspace">
        <nav className="activity" aria-label="WrkCord tools">
          {[
            ["explorer", "▱", "Explorer"],
            ["search", "⌕", "Search"],
            ["git", "⑂", "Source control"],
            ["session", "◉", "Sessions"],
            ["notes", "▤", "Notes and tasks"],
            ["tools", "⊞", "Tools"],
          ].map(([id, icon, title]) => (
            <Button
              key={id}
              title={title}
              className={section === id ? "active" : ""}
              onClick={() => setSection(id)}
            >
              <span>{icon}</span>
              <small>{title.split(" ")[0]}</small>
            </Button>
          ))}
          <div className="activity-bottom">
            <Button
              title="Settings and help"
              onClick={() => setModal({ type: "help" })}
            >
              ⚙
            </Button>
          </div>
        </nav>
        <aside className="sidebar">
          <div className="panel-title">
            <span>
              {section === "git" ? "SOURCE CONTROL" : section.toUpperCase()}
            </span>
            <span className="panel-actions">
              {section === "explorer" && (
                <>
                  <Button
                    title="New file"
                    onClick={() =>
                      api
                        ? ask("Create file", "untitled.ts", async (name) => {
                            await api.call("/api/file", {
                              root,
                              path: name,
                              content: "",
                              revision: null,
                            });
                            await refreshTree();
                            await open(name);
                            setModal(null);
                          })
                        : scratch()
                    }
                  >
                    ＋
                  </Button>
                  <Button
                    title="Refresh files"
                    onClick={() => void work(() => refreshTree())}
                  >
                    ↻
                  </Button>
                </>
              )}
            </span>
          </div>
          {section === "explorer" && (
            <>
              <div className="project-label">
                {project?.name || "SCRATCHPADS"}
                <span>{project?.trusted ? "trusted" : "restricted"}</span>
              </div>
              {api ? (
                <div className="file-tree">{treeNodes()}</div>
              ) : (
                <div className="empty compact">
                  <span className="empty-icon">▱</span>
                  <h3>Your projects, right here.</h3>
                  <p>
                    Connect a companion to open a local folder. Scratchpads work
                    immediately.
                  </p>
                  <Button
                    className="primary"
                    onClick={() => setModal({ type: "connect" })}
                  >
                    Connect a project
                  </Button>
                  <Button onClick={() => scratch()}>New scratchpad</Button>
                </div>
              )}
              {api && (
                <div className="sidebar-footer">
                  <Button
                    onClick={() =>
                      ask("Create directory", "src", async (name) => {
                        await api.call("/api/mkdir", { root, path: name });
                        await refreshTree();
                        setModal(null);
                      })
                    }
                  >
                    New folder
                  </Button>
                  <Button onClick={trust}>
                    {project?.trusted ? "Manage trust" : "Trust project"}
                  </Button>
                </div>
              )}
            </>
          )}
          {section === "search" && (
            <div className="panel-body">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void work(async () => {
                    const result = await api!.call(
                      `/api/search?root=${root}&q=${encodeURIComponent(query)}`,
                    );
                    setSearch(result.results);
                    if (result.truncated)
                      notify("Showing the first 200 matches");
                  });
                }}
              >
                <input
                  aria-label="Search project"
                  placeholder="Search project text…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button className="primary" disabled={!api || !query}>
                  Search
                </button>
              </form>
              <div className="search-results">
                {search.map((item, i) => (
                  <button
                    key={i}
                    onClick={() => void work(() => open(item.path, item.line))}
                  >
                    <strong>
                      {item.path}:{item.line}
                    </strong>
                    <code>{item.text}</code>
                  </button>
                ))}
              </div>
            </div>
          )}
          {section === "git" && (
            <div className="panel-body">
              {!project?.trusted ? (
                <>
                  <p>Git tools require a trusted local project.</p>
                  <Button onClick={trust}>Review project trust</Button>
                </>
              ) : (
                <>
                  <div className="button-row">
                    <Button onClick={() => void work(refreshGit)}>
                      Refresh
                    </Button>
                    <Button onClick={() => gitAction("fetch")}>Fetch</Button>
                    <Button
                      onClick={() =>
                        setModal({ type: "git-remote", data: "push" })
                      }
                    >
                      Push
                    </Button>
                  </div>
                  <div className="button-row">
                    <Button
                      onClick={() =>
                        ask("New branch", "feature/", async (name) => {
                          await gitAction("branch", { name });
                          setModal(null);
                        })
                      }
                    >
                      Branch
                    </Button>
                    <Button
                      onClick={() =>
                        setModal({ type: "git-remote", data: "pull" })
                      }
                    >
                      Pull
                    </Button>
                    <Button
                      onClick={() =>
                        setModal({ type: "git-remote", data: "stash" })
                      }
                    >
                      Stash
                    </Button>
                  </div>
                  {git?.files.map((f: any) => (
                    <div className="git-file" key={f.path}>
                      <Button
                        onClick={() =>
                          void work(async () => {
                            const r = await api!.call(
                              `/api/git/diff?root=${root}&path=${encodeURIComponent(f.path)}`,
                            );
                            setOutput(
                              r.diff ||
                                "No unstaged diff (new files are visible in the editor).",
                            );
                            setBottom("output");
                          })
                        }
                      >
                        <code>{f.status}</code>
                        {f.path}
                      </Button>
                      <Button
                        title={`Stage ${f.path}`}
                        onClick={() => gitAction("stage", { paths: [f.path] })}
                      >
                        ＋
                      </Button>
                      <Button
                        title={`Unstage ${f.path}`}
                        onClick={() =>
                          gitAction("unstage", { paths: [f.path] })
                        }
                      >
                        −
                      </Button>
                    </div>
                  ))}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      void gitAction("commit", {
                        message: data.get("message"),
                      });
                    }}
                  >
                    <textarea
                      name="message"
                      aria-label="Commit message"
                      placeholder="Describe your changes"
                      required
                    />
                    <button className="primary">Commit staged changes</button>
                  </form>
                  <Button
                    onClick={() =>
                      void work(async () => {
                        const r = await api!.call(
                          `/api/git/diff?root=${root}&staged=true`,
                        );
                        scratch("changes.patch", r.diff);
                      })
                    }
                  >
                    Open staged patch
                  </Button>
                </>
              )}
            </div>
          )}
          {section === "session" && (
            <div className="panel-body">
              {!session ? (
                <>
                  <div className="session-illustration">
                    ◉ <span>↔</span> ◉
                  </div>
                  <h3>Build in the same room.</h3>
                  <p>
                    Share selected files, follow a teammate, and preserve
                    checkpoints. Voice stays in Discord.
                  </p>
                  <Button
                    className="primary full"
                    onClick={() => setModal({ type: "session" })}
                  >
                    Create session
                  </Button>
                  <Button
                    className="full"
                    onClick={() => setModal({ type: "join" })}
                  >
                    Join with invitation
                  </Button>
                </>
              ) : (
                <>
                  <h3>{session.title}</h3>
                  <div className="session-status">
                    <span
                      className={`dot ${connection === "online" ? "green" : ""}`}
                    />
                    {connection} · {session.role}
                  </div>
                  <div className="button-row">
                    <Button
                      disabled={session.role !== "owner"}
                      onClick={() => setModal({ type: "invite" })}
                    >
                      Invite
                    </Button>
                    <Button
                      disabled={!["owner", "editor"].includes(session.role)}
                      onClick={() =>
                        ask(
                          "Name checkpoint",
                          "Working checkpoint",
                          async (title) => {
                            await sessionAPI().call("/api/checkpoint", {
                              title,
                            });
                            setModal(null);
                            notify("Checkpoint saved");
                          },
                        )
                      }
                    >
                      Checkpoint
                    </Button>
                  </div>
                  <Button
                    className="full"
                    disabled={!api || session.role !== "owner"}
                    onClick={() => setModal({ type: "apply-session" })}
                  >
                    Review and apply to local project
                  </Button>
                  <div className="section-label">SHARED FILES</div>
                  {session.files?.map((f: any) => (
                    <button
                      key={f.id}
                      className="file-row"
                      onClick={() => openSession(f)}
                    >
                      <span className="file-icon">◇</span>
                      {f.path}
                    </button>
                  ))}
                  <div className="section-label">PARTICIPANTS</div>
                  {session.members?.map((m: any) => (
                    <div className="participant" key={m.actor}>
                      <span className="avatar">
                        {m.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div>
                        <strong>{m.name}</strong>
                        <small>
                          {m.role}
                          {presence[m.actor] ? " · editing" : ""}
                        </small>
                      </div>
                      {m.actor !== session.actor && (
                        <Button
                          onClick={() =>
                            setFollow(follow === m.actor ? "" : m.actor)
                          }
                        >
                          {follow === m.actor ? "Unfollow" : "Follow"}
                        </Button>
                      )}
                      {session.role === "owner" &&
                        m.actor !== session.actor && (
                          <Button
                            title={`Revoke ${m.name}`}
                            onClick={() =>
                              void work(() =>
                                sessionAPI().call("/api/member", {
                                  actor: m.actor,
                                  role: "revoked",
                                }),
                              )
                            }
                          >
                            ×
                          </Button>
                        )}
                    </div>
                  ))}
                  <div className="section-label">CHECKPOINTS</div>
                  {session.checkpoints?.map((c: any) => (
                    <Button
                      key={c.id}
                      className="checkpoint"
                      onClick={() =>
                        void work(async () => {
                          const result = await sessionAPI().call(
                            `/api/checkpoint?id=${c.id}`,
                          );
                          download(
                            `checkpoint-${c.id}.json`,
                            JSON.stringify(result, null, 2),
                          );
                        })
                      }
                    >
                      {c.title}
                      <small>{formatTime(c.createdAt)}</small>
                    </Button>
                  ))}
                  {session.role === "owner" && (
                    <Button
                      className="full danger"
                      onClick={() => setModal({ type: "end-session" })}
                    >
                      End and delete session
                    </Button>
                  )}
                  <Button
                    className="full danger"
                    onClick={() => {
                      setTabs((current) =>
                        current.map((t) =>
                          t.source === "session"
                            ? {
                                ...t,
                                source: "scratch",
                                text:
                                  collaboration.current
                                    ?.doc(t.fileId!)
                                    .getText("text")
                                    .toString() || t.text,
                              }
                            : t,
                        ),
                      );
                      collaboration.current?.close();
                      collaboration.current = null;
                      setSession(null);
                      setConnection("offline");
                      setPresence({});
                      notify(
                        "Left session. Open documents retained as private scratchpads.",
                      );
                    }}
                  >
                    Leave session
                  </Button>
                </>
              )}
            </div>
          )}
          {section === "notes" && (
            <div className="panel-body">
              <h3>Project notebook</h3>
              <textarea
                className="notes"
                aria-label="Project notes"
                placeholder="Decisions, links, and things to remember…"
                value={notes.text}
                onChange={(e) =>
                  setNotes((n) => ({ ...n, text: e.target.value }))
                }
              />
              <Button
                className="primary full"
                disabled={!api}
                onClick={() =>
                  void work(async () => {
                    await api!.call("/api/notes", { root, ...notes });
                    notify("Notes and tasks saved");
                  })
                }
              >
                Save notebook
              </Button>
              <div className="section-label">TASKS</div>
              {notes.tasks.map((t) => (
                <div className="task-item" key={t.id}>
                  <select
                    aria-label={`Status of ${t.title}`}
                    value={t.status}
                    onChange={(e) =>
                      setNotes((n) => ({
                        ...n,
                        tasks: n.tasks.map((x) =>
                          x.id === t.id ? { ...x, status: e.target.value } : x,
                        ),
                      }))
                    }
                  >
                    <option value="todo">To do</option>
                    <option value="doing">Doing</option>
                    <option value="done">Done</option>
                  </select>
                  <span>{t.title}</span>
                  <Button
                    title="Remove task"
                    onClick={() =>
                      setNotes((n) => ({
                        ...n,
                        tasks: n.tasks.filter((x) => x.id !== t.id),
                      }))
                    }
                  >
                    ×
                  </Button>
                </div>
              ))}
              <Button
                onClick={() =>
                  ask("Add task", "", async (title) => {
                    setNotes((n) => ({
                      ...n,
                      tasks: [...n.tasks, { id: uid(), title, status: "todo" }],
                    }));
                    setModal(null);
                  })
                }
              >
                ＋ Add task
              </Button>
            </div>
          )}
          {section === "tools" && (
            <div className="panel-body tool-list">
              {[
                [
                  "preview",
                  "▧",
                  "Static preview",
                  "Preview a saved HTML project",
                ],
                [
                  "request",
                  "⇄",
                  "API client",
                  "Send a request from your machine",
                ],
                [
                  "database",
                  "▥",
                  "Database viewer",
                  "Read local SQLite tables",
                ],
                [
                  "language",
                  "λ",
                  "Language server",
                  "Connect local Python, Go, Rust, or other tooling",
                ],
                [
                  "debug",
                  "◈",
                  "Node debugger",
                  "Breakpoints, stepping, variables, and evaluation",
                ],
                [
                  "run",
                  "▷",
                  "Task runner",
                  "Execute a command or isolated snapshot",
                ],
                [
                  "trash",
                  "↶",
                  "File recovery",
                  "Restore files deleted in WrkCord",
                ],
              ].map(([id, icon, title, description]) => (
                <Button
                  key={id}
                  disabled={!api}
                  onClick={() =>
                    id === "trash"
                      ? void work(async () =>
                          setModal({
                            type: id,
                            data: await api!.call("/api/trash"),
                          }),
                        )
                      : setModal({ type: id })
                  }
                >
                  <span>{icon}</span>
                  <strong>{title}</strong>
                  <small>{description}</small>
                </Button>
              ))}
            </div>
          )}
        </aside>
        <main className="main">
          <div className="tabs" role="tablist">
            {tabs.map((tab) => (
              <div
                key={tab.id}
                className={`tab ${tab.id === activeId ? "active" : ""}`}
              >
                <button
                  role="tab"
                  aria-selected={tab.id === activeId}
                  onClick={() => {
                    setActiveId(tab.id);
                    setDiff(null);
                  }}
                >
                  <span className="file-icon">
                    {language(tab.path) === "typescript" ? "TS" : "◇"}
                  </span>
                  {tab.path.split("/").pop()}
                  {tab.text !== tab.saved &&
                    ["local", "scratch"].includes(tab.source) && (
                      <span className="dirty">●</span>
                    )}
                  {tab.external && (
                    <span title="Changed on disk" className="dirty">
                      !
                    </span>
                  )}
                  {tab.source === "session" && (
                    <span className="live-badge">LIVE</span>
                  )}
                </button>
                <Button
                  title={`Close ${tab.path}`}
                  onClick={() => closeTab(tab)}
                >
                  ×
                </Button>
              </div>
            ))}
            <Button title="New scratchpad" onClick={() => scratch()}>
              ＋
            </Button>
          </div>
          {active && (
            <div className="breadcrumbs">
              <span>
                {active.source === "local" ? project?.name : active.source}
              </span>
              <span>›</span>
              <span>{active.path}</span>
              <div className="breadcrumb-actions">
                {active.source === "local" && (
                  <>
                    <Button
                      onClick={() =>
                        void work(async () => {
                          const disk = await api!.call(
                            `/api/file?root=${active.root}&path=${encodeURIComponent(active.path)}`,
                          );
                          setDiff({
                            before: disk.content,
                            after: active.text,
                            path: active.path,
                            revision: disk.revision,
                          });
                        })
                      }
                    >
                      Compare disk
                    </Button>
                    <Button
                      onClick={() =>
                        ask("Rename file", active.path, async (name) => {
                          if (active.text !== active.saved)
                            throw new Error("Save before renaming");
                          await api!.call("/api/rename", {
                            root: active.root,
                            from: active.path,
                            to: name,
                          });
                          setTabs((current) =>
                            current.map((t) =>
                              t.id === active.id ? { ...t, path: name } : t,
                            ),
                          );
                          await refreshTree();
                          setModal(null);
                        })
                      }
                    >
                      Rename
                    </Button>
                    <Button
                      onClick={() => setModal({ type: "delete", data: active })}
                    >
                      Delete
                    </Button>
                  </>
                )}
                <Button onClick={() => editor.current?.format()}>Format</Button>
                <Button
                  disabled={active.source === "artifact"}
                  onClick={() => void work(save)}
                >
                  Save
                </Button>
              </div>
            </div>
          )}
          {follow && (
            <div className="follow-banner">
              Following {presence[follow]?.name || "participant"} · Press Escape
              to stop
              <Button onClick={() => setFollow("")}>Stop following</Button>
            </div>
          )}
          <div
            className="editor-area"
            onWheel={() => {
              if (follow) setFollow("");
            }}
          >
            {diff ? (
              <>
                <div className="diff-banner">
                  Disk version ↔ editor buffer
                  <Button onClick={() => setDiff(null)}>
                    Close comparison
                  </Button>
                  <Button
                    onClick={() => {
                      setTabs((current) =>
                        current.map((t) =>
                          t.id === activeId
                            ? {
                                ...t,
                                text: diff.before,
                                saved: diff.before,
                                revision: diff.revision,
                                external: false,
                              }
                            : t,
                        ),
                      );
                      setDiff(null);
                      notify("Reloaded the latest disk revision");
                    }}
                  >
                    Use disk text
                  </Button>
                </div>
                <Diff {...diff} />
              </>
            ) : active ? (
              <Editor
                id={active.id}
                path={active.path}
                text={active.text}
                onChange={update}
                onPosition={(p) => {
                  setPosition(p);
                  if (active.source === "session")
                    collaboration.current?.send({
                      type: "presence",
                      fileId: active.fileId,
                      position: p,
                    });
                }}
                onMarkers={setMarkers}
                handle={editor}
                cursors={Object.values(presence).filter(
                  (p) => p.fileId === active.fileId,
                )}
                readOnly={
                  active.source === "artifact" ||
                  (active.source === "session" &&
                    !["owner", "editor"].includes(session?.role))
                }
                document={
                  active.source === "session"
                    ? collaboration.current?.doc(active.fileId!)
                    : undefined
                }
              />
            ) : (
              <div className="empty">
                <span className="brand-mark big">W</span>
                <h2>
                  A little less switching.
                  <br />A lot more building.
                </h2>
                <p>Open a file or start a scratchpad.</p>
                <Button className="primary" onClick={() => scratch()}>
                  New scratchpad
                </Button>
              </div>
            )}
          </div>
          <section className="bottom-panel">
            <div className="bottom-tabs">
              {["problems", "terminal", "runs", "debug", "output"].map((id) => (
                <Button
                  key={id}
                  className={bottom === id ? "selected" : ""}
                  onClick={() => setBottom(id)}
                >
                  {id}
                  {id === "problems" && (
                    <span className="count">{markers.length}</span>
                  )}
                </Button>
              ))}
              <div className="spacer" />
              {bottom === "terminal" && (
                <span className="muted">Private · local machine</span>
              )}
              {bottom === "runs" && (
                <Button onClick={() => setModal({ type: "run" })}>
                  ＋ Run
                </Button>
              )}
            </div>
            <div className="bottom-content">
              {bottom === "problems" &&
                (markers.length ? (
                  markers.map((m, i) => (
                    <button
                      className="problem"
                      key={i}
                      onClick={() =>
                        editor.current?.go({
                          lineNumber: m.startLineNumber,
                          column: m.startColumn,
                        })
                      }
                    >
                      <span>{m.severity === 8 ? "●" : "▲"}</span>
                      {m.message}
                      <small>
                        {m.startLineNumber}:{m.startColumn}
                      </small>
                    </button>
                  ))
                ) : (
                  <div className="quiet">
                    <span>✓</span>No problems reported in the active document.
                  </div>
                ))}
              {bottom === "terminal" &&
                (api && project?.trusted ? (
                  <Terminal api={api} root={root} />
                ) : (
                  <div className="quiet">
                    Connect and trust a local project to start a private
                    terminal.<Button onClick={trust}>Review trust</Button>
                  </div>
                ))}
              {bottom === "runs" &&
                (runs.length ? (
                  runs.map((run) => (
                    <div className="run-item" key={run.id}>
                      <span className={`run-status ${run.status}`}>
                        {run.status}
                      </span>
                      <Button
                        onClick={() => {
                          setOutput(run.log);
                          setBottom("output");
                        }}
                      >
                        <code>
                          {run.executable} {run.argv?.join(" ")}
                        </code>
                        <small>
                          {run.mode} ·{" "}
                          {run.liveWorkingTree
                            ? "live local files"
                            : `checkpoint ${run.checkpoint?.slice(0, 8)}`}
                        </small>
                      </Button>
                      {run.status === "running" ? (
                        <Button
                          onClick={() =>
                            void work(() =>
                              api!.call("/api/run/stop", { id: run.id }),
                            )
                          }
                        >
                          Stop
                        </Button>
                      ) : (
                        <Button
                          onClick={() =>
                            scratch(
                              "run-result.json",
                              JSON.stringify(run, null, 2),
                            )
                          }
                        >
                          Open result
                        </Button>
                      )}
                    </div>
                  ))
                ) : (
                  <div className="quiet">
                    Run a task to see its output and result here.
                  </div>
                ))}
              {bottom === "debug" &&
                (debug ? (
                  <div className="debug-panel">
                    <div className="button-row">
                      <strong>
                        {debug.path} · {debug.status}
                      </strong>
                      {[
                        "resume",
                        "pause",
                        "stepOver",
                        "stepInto",
                        "stepOut",
                        "stop",
                      ].map((action) => (
                        <Button
                          key={action}
                          disabled={debug.status === "stopped"}
                          onClick={() =>
                            void work(() =>
                              api!.call("/api/debug/command", {
                                id: debug.id,
                                action,
                              }),
                            )
                          }
                        >
                          {action}
                        </Button>
                      ))}
                      <Button
                        onClick={() =>
                          ask(
                            "Breakpoint line",
                            String(position.lineNumber),
                            async (line) => {
                              await api!.call("/api/debug/command", {
                                id: debug.id,
                                action: "breakpoint",
                                path: active?.path || debug.path,
                                line: Number(line),
                              });
                              setModal(null);
                            },
                          )
                        }
                      >
                        ＋ Breakpoint
                      </Button>
                      <Button
                        onClick={() =>
                          ask("Evaluate expression", "", async (expression) => {
                            const result = await api!.call(
                              "/api/debug/command",
                              {
                                id: debug.id,
                                action: "evaluate",
                                expression,
                                frame: debug.frames?.[0]?.id,
                              },
                            );
                            setOutput(JSON.stringify(result, null, 2));
                            setBottom("output");
                            setModal(null);
                          })
                        }
                      >
                        Evaluate
                      </Button>
                    </div>
                    {debug.frames?.map((frame: any) => (
                      <div className="debug-frame" key={frame.id}>
                        <Button
                          onClick={() =>
                            frame.path &&
                            void work(() => open(frame.path, frame.line))
                          }
                        >
                          {frame.name} · {frame.path || "Node internals"}:
                          {frame.line}
                        </Button>
                        {frame.scopes.map((scope: any) => (
                          <Button
                            key={scope.objectId}
                            onClick={() =>
                              void work(async () => {
                                const result = await api!.call(
                                  "/api/debug/command",
                                  {
                                    id: debug.id,
                                    action: "variables",
                                    objectId: scope.objectId,
                                  },
                                );
                                setOutput(JSON.stringify(result, null, 2));
                                setBottom("output");
                              })
                            }
                          >
                            {scope.name} variables
                          </Button>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="quiet">
                    Start a trusted local JavaScript file in the Node debugger.
                    <Button onClick={() => setModal({ type: "debug" })}>
                      Start debugger
                    </Button>
                  </div>
                ))}
              {bottom === "output" && (
                <pre className="output">
                  {output || "Task and Git output will appear here."}
                </pre>
              )}
            </div>
          </section>
        </main>
        {mode === "session" && (
          <aside className="review-panel">
            <div className="panel-title">
              SESSION REVIEW
              <Button
                title="Close review panel"
                onClick={() => setMode("work")}
              >
                ×
              </Button>
            </div>
            <div className="panel-body">
              <div className="voice-note">
                ◉ <strong>Keep the conversation going</strong>
                <p>
                  Join your Discord voice channel normally. Session access is
                  independent of voice membership.
                </p>
              </div>
              <Button
                className="primary full"
                disabled={
                  !session ||
                  active?.source !== "session" ||
                  session.role === "viewer"
                }
                onClick={() => setModal({ type: "comment" })}
              >
                ＋ Comment or suggest
              </Button>
              {session?.comments?.map((c: any) => (
                <article
                  className={`comment ${c.resolved ? "resolved" : ""}`}
                  key={c.id}
                >
                  <div>
                    <strong>{c.author}</strong>
                    <small>{formatTime(c.createdAt)}</small>
                  </div>
                  <small>
                    {session.files.find((f: any) => f.id === c.fileId)?.path}:
                    {c.line} · revision {c.revision.slice(0, 7)}
                  </small>
                  <p>{c.text}</p>
                  {c.suggestion !== undefined && (
                    <details>
                      <summary>Proposed replacement</summary>
                      <pre>{c.suggestion}</pre>
                    </details>
                  )}
                  {c.resolved ? (
                    <small>Resolved</small>
                  ) : (
                    <div className="button-row">
                      {(session.role === "owner" ||
                        session.actor === c.actor) && (
                        <Button
                          onClick={() =>
                            void work(() =>
                              sessionAPI().call("/api/comment/resolve", {
                                id: c.id,
                              }),
                            )
                          }
                        >
                          Resolve
                        </Button>
                      )}
                      {c.suggestion !== undefined &&
                        session.role === "owner" && (
                          <Button
                            onClick={() =>
                              void work(() =>
                                sessionAPI().call("/api/comment/resolve", {
                                  id: c.id,
                                  apply: true,
                                }),
                              )
                            }
                          >
                            Apply proposal
                          </Button>
                        )}
                    </div>
                  )}
                </article>
              ))}
              {session && (
                <Button
                  className="full"
                  onClick={() =>
                    scratch(
                      "handoff.md",
                      `# ${session.title}\n\n## Checkpoints\n${session.checkpoints?.map((c: any) => `- ${c.title} (${c.hash.slice(0, 12)})`).join("\n") || "None"}\n\n## Open questions\n${
                        session.comments
                          ?.filter((c: any) => !c.resolved)
                          .map((c: any) => `- ${c.text}`)
                          .join("\n") || "None"
                      }\n\n## Tests and execution\nAdd verified run results before sharing.\n`,
                    )
                  }
                >
                  Create handoff draft
                </Button>
              )}
            </div>
          </aside>
        )}
      </div>
      {(error || message) && (
        <div
          className={`notice ${error ? "error" : ""}`}
          role={error ? "alert" : "status"}
        >
          <span>{error ? "!" : "✓"}</span>
          <span className="notice-message">{error || message}</span>
          <Button
            title="Dismiss notification"
            onClick={() => {
              setError("");
              setMessage("");
            }}
          >
            ×
          </Button>
        </div>
      )}
      <footer className="statusbar">
        <span className={`dot ${api ? "green" : ""}`} />
        <span>
          {busy ? "Working…" : api ? "Companion connected" : "Scratchpad mode"}
        </span>
        <span>
          {active?.source === "session"
            ? pending
              ? "Edits pending sync"
              : `Session ${connection}`
            : active?.text !== active?.saved
              ? "Unsaved editor buffer"
              : "Buffer unchanged"}
        </span>
        <div className="spacer" />
        <Button
          className={mode === "chat" ? "current" : ""}
          onClick={() => setMode("chat")}
        >
          Chat
        </Button>
        <Button
          className={mode === "work" ? "current" : ""}
          onClick={() => setMode("work")}
        >
          Work
        </Button>
        <Button
          className={mode === "session" ? "current" : ""}
          onClick={() => setMode("session")}
        >
          Session
        </Button>
        <span>
          Ln {position.lineNumber}, Col {position.column}
        </span>
        <span>{active ? language(active.path) : "UTF-8"}</span>
      </footer>

      {modal?.type === "prompt" && (
        <Dialog
          title={modal.title}
          onClose={() => setModal(null)}
          onSubmit={(d: any) => void work(async () => modal.submit?.(d.value))}
        >
          <Field
            label={modal.title}
            name="value"
            value={modal.value}
            required
          />
        </Dialog>
      )}
      {modal?.type === "connect" && (
        <Dialog
          title="Connect your local companion"
          submit="Pair companion"
          onClose={() => setModal(null)}
          onSubmit={(d: any) =>
            void work(async () => {
              const url = validServer(d.url);
              const client = new API(url);
              const result = await client.call("/api/pair", {
                code: d.code.trim(),
              });
              client.token = result.token;
              setAPI(client);
              setRoots(
                result.roots.map((r: any) => ({ ...r, trusted: false })),
              );
              setRoot(result.roots[0]?.id || "");
              setModal(null);
              notify("Connected. Files remain on your machine.");
            })
          }
        >
          <p>
            The companion authorizes only folders you explicitly start it with.
            Pairing codes are single-use; credentials stay in this window.
          </p>
          <pre className="command">
            npm run companion -- --root /path/to/project
          </pre>
          <Field
            label="Companion URL"
            name="url"
            value={
              api?.base ||
              (window.parent === window && location.port !== "38474"
                ? location.origin
                : "http://127.0.0.1:38473")
            }
            required
          />
          <Field
            label="One-time pairing code from your terminal"
            name="code"
            type="password"
            required
          />
          {api && (
            <Button
              className="danger"
              onClick={() =>
                void work(async () => {
                  await api.call("/api/disconnect", {});
                  setAPI(null);
                  setRoots([]);
                  setRoot("");
                  setModal(null);
                })
              }
            >
              Disconnect and revoke this credential
            </Button>
          )}
        </Dialog>
      )}
      {modal?.type === "trust" && (
        <Dialog
          title="Local execution permissions"
          submit={
            project?.trusted ? "Revoke project trust" : "Trust this project"
          }
          onClose={() => setModal(null)}
          onSubmit={() =>
            void work(async () => {
              if (!api || !root) throw new Error("Connect a project first");
              await api.call("/api/trust", {
                root,
                trusted: !project?.trusted,
              });
              setRoots((rs) =>
                rs.map((r) =>
                  r.id === root ? { ...r, trusted: !r.trusted } : r,
                ),
              );
              setModal(null);
              notify(
                project?.trusted
                  ? "Trust revoked; active tasks and terminals stopped"
                  : "Project trusted for local tools",
              );
            })
          }
        >
          <p>
            <strong>{project?.path || "No project connected"}</strong>
          </p>
          <p>
            Local terminals and development tools run with your account’s
            permissions. Dependencies, hooks, and file watchers can execute
            code. Only trust projects and collaborators you trust.
          </p>
          <p>
            Shared-session edits stay separate from this directory. Isolated
            tasks run selected saved files without networking or inherited
            credentials.
          </p>
        </Dialog>
      )}
      {modal?.type === "run" && (
        <Dialog
          title="Run a task"
          submit="Start task"
          onClose={() => setModal(null)}
          onSubmit={(d: any) =>
            void work(async () => {
              const argv = JSON.parse(d.argv || "[]");
              if (
                d.mode === "isolated" &&
                tabs.some((t) => t.root === root && t.text !== t.saved)
              )
                throw new Error(
                  "Save local files before running a frozen snapshot",
                );
              await api!.call("/api/run", {
                root,
                executable: d.executable,
                argv,
                mode: d.mode,
                image: d.image,
                paths: tabs.filter((t) => t.root === root).map((t) => t.path),
                timeout: Number(d.timeout) * 1000,
              });
              setBottom("runs");
              setModal(null);
            })
          }
        >
          <p>
            Local mode uses the live working directory. Isolated mode copies
            open, saved project files into a restricted Docker container; the
            image must already be installed.
          </p>
          <label className="field">
            Environment
            <select name="mode">
              <option value="local">Trusted local machine</option>
              <option value="isolated">Isolated saved-file snapshot</option>
            </select>
          </label>
          <Field
            label="Executable (arguments are separate)"
            name="executable"
            value="node"
            required
          />
          <Field
            label="Arguments as a JSON array"
            name="argv"
            value='["--test"]'
            required
          />
          <Field
            label="Container image (isolated mode only)"
            name="image"
            value="node:22-alpine"
          />
          <Field
            label="Time limit in seconds (maximum 300)"
            name="timeout"
            value="60"
            type="number"
          />
          <Button
            onClick={() =>
              void work(async () => {
                const configured = await api!.call(`/api/tasks?root=${root}`);
                setModal({ type: "configured-tasks", data: configured.tasks });
              })
            }
          >
            Choose a configured project task
          </Button>
        </Dialog>
      )}
      {modal?.type === "configured-tasks" && (
        <Dialog title="Configured tasks" onClose={() => setModal(null)}>
          <p>Tasks from .workbench/tasks.json never execute on project open.</p>
          {modal.data?.length ? (
            modal.data.map((t: any, i: number) => (
              <Button
                key={i}
                className="full"
                onClick={() =>
                  void work(async () => {
                    await api!.call("/api/run", { ...t, root, mode: "local" });
                    setBottom("runs");
                    setModal(null);
                  })
                }
              >
                {t.label || t.executable} {JSON.stringify(t.argv || [])}
              </Button>
            ))
          ) : (
            <pre>
              {
                '{"tasks":[{"label":"Tests","executable":"node","argv":["--test"]}]}'
              }
            </pre>
          )}
        </Dialog>
      )}
      {modal?.type === "share" && (
        <Dialog
          title="Share a reviewable artifact"
          submit="Create link"
          wide
          onClose={() => {
            setModal(null);
            setShareResult("");
          }}
          onSubmit={(d: any) =>
            void work(async () => {
              const files =
                d.scope === "selection"
                  ? [
                      {
                        id: "selection",
                        path: active!.path,
                        text: editor.current?.selection() || active!.text,
                      },
                    ]
                  : d.scope === "current"
                    ? [
                        {
                          id: "current",
                          path: active!.path,
                          text: active!.text,
                        },
                      ]
                    : shareFiles();
              const url = validServer(d.url);
              setRelayURL(url);
              const client = new API(
                url,
                d.credential || collaboration.current?.api.token || relayKey,
              );
              const result = await client.call("/api/artifact", {
                title: d.title,
                kind: d.kind,
                files,
                hours: Number(d.hours),
              });
              const link = `${url}/#artifact=${result.id}&access=${encodeURIComponent(result.access)}`;
              setShareResult(link);
              setShares((current) => [
                ...current,
                { ...result, url, title: d.title },
              ]);
              notify(
                "Artifact created. Anyone with this link can read its contents until expiry.",
              );
            })
          }
        >
          <p>
            Only the selected editor content is uploaded. Links grant read
            access by possession. No code is executed. Secret checks are best
            effort.
          </p>
          <div className="field-grid">
            <Field
              label="Title"
              name="title"
              value={active?.path || "Project snapshot"}
              required
            />
            <label className="field">
              Content
              <select name="scope">
                <option value="current">Current editor buffer</option>
                <option value="selection">Selection (or current buffer)</option>
                <option value="open">Open project buffers</option>
              </select>
            </label>
            <label className="field">
              Artifact type
              <select name="kind">
                <option value="snapshot">Snapshot</option>
                <option value="snippet">Snippet</option>
                <option value="patch">Patch file</option>
                <option value="run">Run result</option>
              </select>
            </label>
            <Field
              label="Expires after hours (1–168)"
              name="hours"
              value="24"
              type="number"
            />
          </div>
          <details open>
            <summary>Current editor preview · {active?.path}</summary>
            <pre className="share-preview">{active?.text.slice(0, 6000)}</pre>
          </details>
          <Field label="Relay URL" name="url" value={relayURL} required />
          <Field
            label="Relay administrator credential, or current session host"
            name="credential"
            type="password"
            value={relayKey}
          />
          <div className="button-row">
            <Button
              onClick={() =>
                void work(async () => {
                  await clipboard(
                    `\`\`\`${language(active!.path)}\n${editor.current?.selection() || active!.text}\n\`\`\``,
                  );
                  notify(
                    "Code copied. Review the destination and paste into Discord.",
                  );
                })
              }
            >
              Copy Discord code block
            </Button>
            <Button
              onClick={() =>
                download(
                  "wrkcord-snapshot.json",
                  JSON.stringify({ version: 1, files: shareFiles() }, null, 2),
                )
              }
            >
              Export open files
            </Button>
          </div>
          {shares.length > 0 && (
            <details>
              <summary>Links created in this window</summary>
              {shares.map((s) => (
                <div className="recovery-item" key={s.id}>
                  <span>{s.title}</span>
                  <Button
                    onClick={() =>
                      void work(async () => {
                        await new API(s.url, s.manage).call(
                          "/api/artifact/revoke",
                          { id: s.id },
                        );
                        setShares((current) =>
                          current.filter((x) => x.id !== s.id),
                        );
                        setShareResult("");
                        notify("Link revoked");
                      })
                    }
                  >
                    Revoke link
                  </Button>
                </div>
              ))}
            </details>
          )}
          {shareResult && (
            <div className="share-result">
              <input aria-label="Share link" readOnly value={shareResult} />
              <Button
                onClick={() =>
                  void work(async () => {
                    await clipboard(shareResult);
                    notify(
                      "Link copied. Paste it into the intended Discord conversation.",
                    );
                  })
                }
              >
                Copy link
              </Button>
            </div>
          )}
        </Dialog>
      )}
      {modal?.type === "session" && (
        <Dialog
          title="Create a live coding session"
          submit="Create session"
          onClose={() => setModal(null)}
          onSubmit={(d: any) =>
            void work(async () => {
              const url = validServer(d.url),
                client = new API(url, d.key);
              const files = shareFiles();
              if (!files.length) throw new Error("Open at least one file");
              const result = await client.call("/api/sessions", {
                title: d.title,
                name: d.name,
                files,
              });
              setRelayURL(url);
              setRelayKey(d.key);
              startSession(url, result);
              setModal(null);
              notify(
                "Session created. Only open project buffers were uploaded.",
              );
            })
          }
        >
          <p>
            Share the {shareFiles().length} open buffer(s) listed below.
            Collaborative edits live in the session; local files and terminals
            are never granted to guests.
          </p>
          <ul>
            {shareFiles().map((f) => (
              <li key={f.id}>{f.path}</li>
            ))}
          </ul>
          <Field
            label="Session name"
            name="title"
            value={project?.name || "Pairing session"}
            required
          />
          <Field label="Your display name" name="name" value="Host" required />
          <Field label="Relay URL" name="url" value={relayURL} required />
          <Field
            label="Relay administrator credential"
            name="key"
            type="password"
            value={relayKey}
            required
          />
          <pre className="command">npm run relay</pre>
        </Dialog>
      )}
      {modal?.type === "join" && (
        <Dialog
          title="Join a coding session"
          submit="Join session"
          onClose={() => setModal(null)}
          onSubmit={(d: any) =>
            void work(async () => {
              const url = validServer(d.url),
                result = await new API(url).call("/api/join", {
                  code: d.code.trim(),
                  name: d.name,
                });
              setRelayURL(url);
              startSession(url, result);
              setModal(null);
            })
          }
        >
          <p>
            Invitations are single-use and expire after one hour. Joining never
            grants access to your local files or shell.
          </p>
          <Field
            label="Relay URL"
            name="url"
            value={modal.data?.url || relayURL}
            required
          />
          <Field
            label="Invitation code"
            name="code"
            value={modal.data?.code}
            required
          />
          <Field label="Your display name" name="name" required />
        </Dialog>
      )}
      {modal?.type === "invite" && (
        <Dialog
          title="Invite a collaborator"
          submit="Create invitation"
          onClose={() => {
            setModal(null);
            setShareResult("");
          }}
          onSubmit={(d: any) =>
            void work(async () => {
              const result = await sessionAPI().call("/api/invite", {
                role: d.role,
              });
              setShareResult(
                `${sessionAPI().base}/#join=${encodeURIComponent(result.code)}`,
              );
            })
          }
        >
          <label className="field">
            Access
            <select name="role">
              <option value="viewer">Viewer — read shared files</option>
              <option value="reviewer">Reviewer — comment and suggest</option>
              <option value="editor">Editor — change shared documents</option>
            </select>
          </label>
          <p>Execution and terminal access are never included.</p>
          {shareResult && (
            <div className="share-result">
              <input
                readOnly
                aria-label="Invitation link"
                value={shareResult}
              />
              <Button
                onClick={() =>
                  void work(async () => {
                    await clipboard(shareResult);
                    notify("Invitation copied");
                  })
                }
              >
                Copy invitation
              </Button>
            </div>
          )}
        </Dialog>
      )}
      {modal?.type === "end-session" && (
        <Dialog
          title="End and delete this shared session?"
          submit="Delete session"
          onClose={() => setModal(null)}
          onSubmit={() =>
            void work(async () => {
              await sessionAPI().call("/api/session/delete", {});
              setModal(null);
              notify(
                "Session deleted from relay. Already downloaded copies cannot be erased.",
              );
            })
          }
        >
          <p>
            All invitations and participant access will end. Relay documents,
            comments, and checkpoints will be removed. Export any work you need
            first.
          </p>
        </Dialog>
      )}
      {modal?.type === "apply-session" && (
        <Dialog
          title="Apply session files to your local project"
          submit="Apply reviewed files"
          onClose={() => setModal(null)}
          onSubmit={() =>
            void work(async () => {
              if (tabs.some((t) => t.root === root && t.text !== t.saved))
                throw new Error("Save or discard local editor changes first");
              const current = await sessionAPI().call("/api/session");
              const result = await api!.call("/api/apply", {
                root,
                files: current.files,
              });
              if (result.conflicts.length) {
                setOutput(JSON.stringify(result, null, 2));
                setBottom("output");
                throw new Error(
                  `${result.applied.length} files applied; conflicts require review in Output`,
                );
              }
              await refreshTree();
              setModal(null);
              notify(
                `Applied ${result.applied.length} file(s). Reopen or compare existing editor buffers.`,
              );
            })
          }
        >
          <p>
            Destination: <strong>{project?.path}</strong>
          </p>
          <p>
            This writes shared code onto your machine. Running watchers or
            development servers may execute it immediately. Stop them before
            applying untrusted edits.
          </p>
          <p>
            Files are checked against their original disk revisions. Conflicts
            stop the operation; external filesystem races may produce a reported
            partial result.
          </p>
          <ul>
            {session?.files?.map((f: any) => (
              <li key={f.id}>{f.path}</li>
            ))}
          </ul>
        </Dialog>
      )}
      {modal?.type === "comment" && (
        <Dialog
          title="Review this revision"
          submit="Post review"
          onClose={() => setModal(null)}
          onSubmit={(d: any) =>
            void work(async () => {
              await sessionAPI().call("/api/comment", {
                fileId: active!.fileId,
                line: position.lineNumber,
                text: d.text,
                ...(d.suggestion ? { suggestion: d.suggestion } : {}),
              });
              setModal(null);
            })
          }
        >
          <p>
            {active?.path}:{position.lineNumber}. Comments retain their original
            content revision.
          </p>
          <label className="field">
            Comment
            <textarea name="text" required />
          </label>
          <label className="field">
            Optional complete file replacement
            <textarea
              name="suggestion"
              placeholder="Leave empty for a comment only"
            />
          </label>
        </Dialog>
      )}
      {modal?.type === "palette" && (
        <Dialog title="Command palette" onClose={() => setModal(null)}>
          <Palette
            commands={commands}
            tabs={tabs}
            choose={(fn: () => void) => {
              setModal(null);
              fn();
            }}
            activate={(id) => {
              setActiveId(id);
              setModal(null);
            }}
          />
        </Dialog>
      )}
      {modal?.type === "confirm-close" && (
        <Dialog title="Close unsaved buffer?" onClose={() => setModal(null)}>
          <p>
            {modal.data.tab.path} contains changes that have not been saved to
            its source file.
          </p>
          <div className="button-row">
            <Button
              onClick={() => {
                download(modal.data.tab.path, modal.data.tab.text);
                modal.data.finish();
                setModal(null);
              }}
            >
              Download and close
            </Button>
            <Button
              className="danger"
              onClick={() => {
                modal.data.finish();
                setModal(null);
              }}
            >
              Discard buffer
            </Button>
          </div>
        </Dialog>
      )}
      {modal?.type === "delete" && (
        <Dialog
          title="Move file to WrkCord recovery?"
          submit="Move to recovery"
          onClose={() => setModal(null)}
          onSubmit={() =>
            void work(async () => {
              const t = modal.data;
              if (t.text !== t.saved)
                throw new Error("Save or discard changes before deleting");
              await api!.call("/api/trash", {
                root: t.root,
                path: t.path,
                revision: t.revision,
              });
              closeTab(t);
              await refreshTree();
              setModal(null);
              notify("File moved to recovery");
            })
          }
        >
          <p>{modal.data.path}</p>
          <p>
            This removes the local file and stores its text in the companion
            recovery database.
          </p>
        </Dialog>
      )}
      {modal?.type === "trash" && (
        <Dialog title="File recovery" onClose={() => setModal(null)}>
          {modal.data.entries.length ? (
            modal.data.entries.map((t: any) => (
              <div className="recovery-item" key={t.id}>
                <span>{t.path}</span>
                <Button
                  onClick={() =>
                    void work(async () => {
                      await api!.call("/api/restore", { id: t.id });
                      await refreshTree();
                      setModal(null);
                      notify("File restored");
                    })
                  }
                >
                  Restore
                </Button>
              </div>
            ))
          ) : (
            <p>No files in recovery.</p>
          )}
        </Dialog>
      )}
      {modal?.type === "git-remote" && (
        <Dialog
          title={`Confirm Git ${modal.data}`}
          submit={`Run ${modal.data}`}
          onClose={() => setModal(null)}
          onSubmit={() => {
            void gitAction(modal.data);
            setModal(null);
          }}
        >
          <p>
            This acts on <strong>{project?.path}</strong> using your configured
            Git remote and credentials.
          </p>
          {modal.data === "push" && (
            <p>Your commits will be sent to the remote repository.</p>
          )}
        </Dialog>
      )}
      {modal?.type === "preview" && (
        <Dialog
          title="Isolated static preview"
          submit="Open preview"
          wide
          onClose={() => {
            setModal(null);
            setPreview("");
          }}
          onSubmit={(d: any) =>
            void work(async () => {
              const result = await api!.call("/api/preview", {
                root,
                directory: d.directory,
              });
              setPreview(api!.base + result.url);
            })
          }
        >
          <p>
            Serves saved static files in a sandbox without companion
            credentials. The preview expires after one hour and has no network
            request access.
          </p>
          <Field
            label="Project-relative directory containing index.html"
            name="directory"
            value=""
          />
          {preview && (
            <iframe
              className="preview-frame"
              title="Sandboxed project preview"
              sandbox="allow-scripts"
              referrerPolicy="no-referrer"
              src={preview}
            />
          )}
        </Dialog>
      )}
      {modal?.type === "language" && (
        <Dialog
          title="Connect a local language server"
          submit="Start language server"
          onClose={() => setModal(null)}
          onSubmit={(d: any) =>
            void work(async () => {
              if (!api || !project?.trusted)
                throw new Error("Trust a local project first");
              languageServer.current?.close();
              const client = new LanguageServer(
                api,
                project,
                d.language,
                d.executable,
                JSON.parse(d.argv || "[]"),
                notify,
              );
              languageServer.current = client;
              await client.start();
              setModal(null);
            })
          }
        >
          <p>
            Runs an already installed language server on your machine. Supports
            diagnostics, completion, hover, and formatting for open files. No
            automatic installation or project startup execution.
          </p>
          <Field
            label="Monaco language ID"
            name="language"
            value={active ? language(active.path) : "python"}
            required
          />
          <Field
            label="Language server executable"
            name="executable"
            value="pylsp"
            required
          />
          <Field label="Arguments (JSON array)" name="argv" value="[]" />
          <Button
            onClick={() => {
              languageServer.current?.close();
              languageServer.current = null;
              notify("Language server stopped");
              setModal(null);
            }}
          >
            Stop current server
          </Button>
        </Dialog>
      )}
      {modal?.type === "debug" && (
        <Dialog
          title="Start Node debugger"
          submit="Start debugging"
          onClose={() => setModal(null)}
          onSubmit={(d: any) =>
            void work(async () => {
              const result = await api!.call("/api/debug/start", {
                root,
                path: d.path,
                argv: JSON.parse(d.argv || "[]"),
              });
              setDebug(result);
              setBottom("debug");
              setModal(null);
            })
          }
        >
          <p>
            Runs a saved JavaScript file on your trusted local machine, paused
            at entry. Debugging is private and stops after five minutes.
          </p>
          <Field
            label="Project-relative JavaScript file"
            name="path"
            value={active?.path || "index.js"}
            required
          />
          <Field
            label="Program arguments (JSON array)"
            name="argv"
            value="[]"
          />
        </Dialog>
      )}
      {modal?.type === "request" && (
        <Dialog
          title="API request"
          submit="Send request"
          wide
          onClose={() => setModal(null)}
          onSubmit={(d: any) =>
            void work(async () => {
              const result = await api!.call("/api/request", {
                root,
                url: d.url,
                method: d.method,
                headers: JSON.parse(d.headers || "{}"),
                body: d.body,
              });
              setOutput(JSON.stringify(result, null, 2));
              setBottom("output");
              setModal(null);
            })
          }
        >
          <p>
            Sends from your trusted companion machine. No WrkCord credentials
            are forwarded. Review the target and method before sending.
          </p>
          <div className="field-grid">
            <label className="field">
              Method
              <select name="method">
                {["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <Field
              label="URL"
              name="url"
              value="https://example.com"
              required
            />
          </div>
          <label className="field">
            Headers (JSON)
            <textarea name="headers" defaultValue="{}" />
          </label>
          <label className="field">
            Body
            <textarea name="body" />
          </label>
        </Dialog>
      )}
      {modal?.type === "database" && (
        <Dialog
          title="Read-only SQLite viewer"
          submit="Inspect database"
          wide
          onClose={() => setModal(null)}
          onSubmit={(d: any) =>
            void work(async () => {
              const result = await api!.call("/api/database", {
                root,
                path: d.path,
                table: d.table || undefined,
              });
              setModal({ ...modal, data: { ...result, path: d.path } });
            })
          }
        >
          <p>
            Read-only table browsing. At most 100 rows are returned; arbitrary
            SQL and extensions are disabled.
          </p>
          <Field
            label="Project-relative .sqlite or .db file"
            name="path"
            value={modal.data?.path}
            required
          />
          <label className="field">
            Table
            <select name="table">
              <option value="">List tables</option>
              {modal.data?.tables?.map((t: any) => (
                <option key={t.name}>{t.name}</option>
              ))}
            </select>
          </label>
          {modal.data && (
            <pre className="share-preview">
              {JSON.stringify(
                modal.data.rows?.length ? modal.data.rows : modal.data.tables,
                null,
                2,
              )}
            </pre>
          )}
        </Dialog>
      )}
      {modal?.type === "help" && (
        <Dialog
          title="WrkCord · implementation alpha"
          onClose={() => setModal(null)}
        >
          <p>
            A local-first editor, project companion, and collaboration service.
            This is an independently built BetterDiscord extension.
          </p>
          <dl>
            <dt>Save</dt>
            <dd>Ctrl/Cmd S</dd>
            <dt>Command palette</dt>
            <dd>Ctrl/Cmd P</dd>
            <dt>Stop following</dt>
            <dd>Escape or scroll</dd>
          </dl>
          <p>
            Monaco provides language assistance for open JS/TS files. The Node
            inspector debugger is included; VS Code extension hosting and
            generic debugger adapters are not included in this alpha.
          </p>
          <p>
            Only upload projects you intend to share. Revocation cannot erase
            already downloaded content. For public relay hosting, configure TLS,
            backups, and resource limits.
          </p>
          <p>
            Switching away from the Terminal panel closes its private process.
            Tasks continue until stopped or until their timeout.
          </p>
          <div className="button-row">
            <Button
              onClick={() =>
                download(
                  "wrkcord-recovery.json",
                  JSON.stringify(
                    { tabs: tabs.filter((t) => t.source !== "session") },
                    null,
                    2,
                  ),
                )
              }
            >
              Export editor recovery
            </Button>
            <Button
              onClick={() => {
                setMode("work");
                setModal(null);
              }}
            >
              Reset layout
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
function Palette({
  commands,
  tabs,
  choose,
  activate,
}: {
  commands: [string, () => void][];
  tabs: Tab[];
  choose: (fn: () => void) => void;
  activate: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  return (
    <div className="palette">
      <input
        aria-label="Filter commands"
        placeholder="Type a command or open filename…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {commands
        .filter(([name]) => name.toLowerCase().includes(query.toLowerCase()))
        .map(([name, fn]) => (
          <Button key={name} onClick={() => choose(fn)}>
            <span>›</span>
            {name}
          </Button>
        ))}
      {tabs
        .filter((t) => t.path.toLowerCase().includes(query.toLowerCase()))
        .map((t) => (
          <Button key={t.id} onClick={() => activate(t.id)}>
            <span>◇</span>
            {t.path}
          </Button>
        ))}
    </div>
  );
}
