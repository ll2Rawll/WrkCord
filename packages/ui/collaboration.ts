import * as Y from "yjs";
import { API } from "./api";
const base64 = (bytes: Uint8Array) => {
  let result = "";
  for (let i = 0; i < bytes.length; i += 8192)
    result += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(result);
};
const bytes = (value: string) =>
  Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

export class Collaboration {
  docs = new Map<string, Y.Doc>();
  pending = new Set<string>();
  lastSent = new Map<string, number>();
  ws?: WebSocket;
  timer?: ReturnType<typeof setTimeout>;
  stopped = false;
  sequence = 0;
  role = "viewer";
  attempts = 0;
  constructor(
    public api: API,
    public event: (message: any) => void,
  ) {}
  doc(id: string) {
    if (!this.docs.has(id)) {
      const d = new Y.Doc();
      d.getText("text");
      d.on("update", (update: Uint8Array, origin: any) => {
        if (origin === "remote") return;
        this.pending.add(id);
        this.event({ type: "sync-status", pending: true });
        if (this.ws?.readyState === WebSocket.OPEN) {
          const sequence = ++this.sequence;
          this.lastSent.set(id, sequence);
          this.send({
            type: "update",
            fileId: id,
            update: base64(update),
            sequence,
          });
        }
      });
      this.docs.set(id, d);
    }
    return this.docs.get(id)!;
  }
  connect() {
    this.ws = this.api.socket();
    this.event({ type: "connection", status: "connecting" });
    this.ws.onopen = () => this.send({ type: "auth", token: this.api.token });
    this.ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.type === "ready") {
        this.role = m.role;
        this.attempts = 0;
        this.event({ type: "connection", status: "online" });
      }
      if (m.type === "sync" || m.type === "update") {
        Y.applyUpdate(this.doc(m.fileId), bytes(m.update), "remote");
        if (
          m.type === "sync" &&
          this.pending.has(m.fileId) &&
          ["owner", "editor"].includes(this.role)
        ) {
          const sequence = ++this.sequence;
          this.lastSent.set(m.fileId, sequence);
          this.send({
            type: "update",
            fileId: m.fileId,
            update: base64(Y.encodeStateAsUpdate(this.doc(m.fileId))),
            sequence,
          });
        }
      }
      if (m.type === "ack") {
        for (const [id, sequence] of this.lastSent)
          if (sequence === m.sequence) {
            this.pending.delete(id);
            this.lastSent.delete(id);
          }
        this.event({ type: "sync-status", pending: this.pending.size > 0 });
      }
      this.event(m);
    };
    this.ws.onclose = (event) => {
      this.event({
        type: "connection",
        status: event.code === 1008 ? "access changed" : "offline",
      });
      if (!this.stopped && event.code !== 1008)
        this.timer = setTimeout(
          () => this.connect(),
          Math.min(1000 * 2 ** this.attempts++, 15000),
        );
    };
    this.ws.onerror = () => {};
  }
  send(message: any) {
    if (this.ws?.readyState === WebSocket.OPEN)
      this.ws.send(JSON.stringify(message));
  }
  close() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.ws?.close();
    for (const d of this.docs.values()) d.destroy();
  }
}
