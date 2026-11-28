import { randomBytes, timingSafeEqual, createHash } from "node:crypto";

export const token = () => randomBytes(32).toString("base64url");
export const hash = (value) => createHash("sha256").update(value).digest("hex");
export function equal(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function assert(condition, message, status = 400) {
  if (!condition) throw new HttpError(status, message);
}
export function string(value, name, max = 4096) {
  assert(
    typeof value === "string" && value.length <= max && !value.includes("\0"),
    `Invalid ${name}`,
  );
  return value;
}
export async function json(req, limit = 2 * 1024 * 1024) {
  assert(
    (req.headers["content-type"] || "").startsWith("application/json"),
    "Expected application/json",
    415,
  );
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    assert(size <= limit, "Request is too large", 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
}
export function send(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(body));
}
export function failure(res, error) {
  if (!error.status && !["ENOENT", "EEXIST"].includes(error.code))
    console.error(error);
  const status =
    error.status ||
    (error.code === "ENOENT" ? 404 : error.code === "EEXIST" ? 409 : 500);
  send(res, status, {
    error: status === 500 ? "Internal operation failed" : error.message,
  });
}
export function cors(req, res, allowed) {
  const origin = req.headers.origin;
  if (origin && !allowed(origin))
    throw new HttpError(403, "Origin is not allowed");
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return true;
  }
  return false;
}
export const bearer = (req) =>
  (req.headers.authorization || "").replace(/^Bearer /, "");
export function localOrigin(origin) {
  if (origin === "null") return true; // Opaque sandboxed plugin frame; pairing is still mandatory.
  try {
    const u = new URL(origin);
    return (
      ["http:", "https:"].includes(u.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
    );
  } catch {
    return false;
  }
}
export function isMain(url) {
  return process.argv[1] && url === new URL(`file://${process.argv[1]}`).href;
}
export function args(argv = process.argv.slice(2)) {
  const result = {};
  for (let i = 0; i < argv.length; i++) {
    assert(argv[i].startsWith("--"), `Unknown argument ${argv[i]}`);
    const key = argv[i].slice(2),
      value = argv[++i];
    assert(value && !value.startsWith("--"), `Missing --${key} value`);
    (result[key] ||= []).push(value);
  }
  return result;
}
export class Serial {
  queues = new Map();
  async run(key, operation) {
    const before = this.queues.get(key) || Promise.resolve();
    const next = before.catch(() => {}).then(operation);
    this.queues.set(key, next);
    try {
      return await next;
    } finally {
      if (this.queues.get(key) === next) this.queues.delete(key);
    }
  }
}
export function wsSend(ws, message) {
  if (ws.readyState !== 1) return;
  if (ws.bufferedAmount > 2 * 1024 * 1024) {
    ws.close(1013, "Slow consumer");
    return;
  }
  ws.send(JSON.stringify(message));
}
