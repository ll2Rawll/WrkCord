export class API {
  constructor(
    public base: string,
    public token = "",
  ) {
    this.base = base.replace(/\/$/, "");
  }
  async call(endpoint: string, body?: unknown): Promise<any> {
    const response = await fetch(`${this.base}${endpoint}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(result.error || `Request failed (${response.status})`);
    return result;
  }
  socket() {
    return new WebSocket(`${this.base.replace(/^http/, "ws")}/ws`);
  }
}
export function validServer(value: string) {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    !["http:", "https:"].includes(url.protocol)
  )
    throw new Error("Use an HTTP(S) server URL without credentials");
  if (
    url.protocol !== "https:" &&
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  )
    throw new Error("Remote connections require HTTPS");
  return url.origin;
}
export async function clipboard(text: string) {
  if (window.parent !== window) {
    window.parent.postMessage(
      { workbench: true, type: "clipboard", text },
      "*",
    );
    return;
  }
  await navigator.clipboard.writeText(text);
}
export async function recover(): Promise<any> {
  if (window.parent === window) {
    try {
      return JSON.parse(localStorage.getItem("workbench.recovery") || "null");
    } catch {
      return null;
    }
  }
  return new Promise((resolve) => {
    const handler = (event: MessageEvent) => {
      if (
        event.source === window.parent &&
        event.data?.workbench &&
        event.data.type === "recovery"
      ) {
        clearTimeout(timer);
        window.removeEventListener("message", handler);
        resolve(event.data.value);
      }
    };
    const timer = setTimeout(() => {
      window.removeEventListener("message", handler);
      resolve(null);
    }, 2000);
    window.addEventListener("message", handler);
    window.parent.postMessage({ workbench: true, type: "recover" }, "*");
  });
}
export function persist(value: any) {
  if (window.parent !== window)
    window.parent.postMessage({ workbench: true, type: "persist", value }, "*");
  else
    try {
      localStorage.setItem("workbench.recovery", JSON.stringify(value));
    } catch {
      /* Companion drafts are the other recovery layer. */
    }
}
export function download(name: string, content: string) {
  const url = URL.createObjectURL(
    new Blob([content], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const uid = () => crypto.randomUUID();
