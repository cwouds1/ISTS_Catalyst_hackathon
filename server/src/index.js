import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, normalize, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as auth from "./auth.js";

const pub = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public");
const PORT = Number(process.env.PORT || 3000), HOST = process.env.HOST || "0.0.0.0";
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };

const cookieToken = (req) => /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || "")?.[1];
const setCookie = (res, token, maxAge) =>
  res.setHeader("Set-Cookie", `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`);
const json = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
async function body(req) {
  let n = 0, chunks = [];
  for await (const c of req) { n += c.length; if (n > 20_000) throw new auth.HttpError(413, "Too large"); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || "{}"); } catch { throw new auth.HttpError(400, "Bad JSON"); }
}

// Simple per-IP limiter on auth endpoints.
const hits = new Map();
const limited = (ip) => { const t = Date.now(), a = (hits.get(ip) || []).filter((x) => t - x < 60_000); a.push(t); hits.set(ip, a); return a.length > 20; };

async function api(req, res, path) {
  if (req.method === "POST" && limited(req.socket.remoteAddress)) throw new auth.HttpError(429, "Too many requests. Try again in a minute.");
  if (req.method === "GET" && path === "/api/me") {
    const u = auth.userFromToken(cookieToken(req));
    return u ? json(res, 200, { user: u }) : json(res, 401, { error: "Not logged in" });
  }
  if (req.method !== "POST") throw new auth.HttpError(404, "Not found");
  const b = await body(req);
  if (path === "/api/signup") return json(res, 200, await auth.signup(b));
  if (path === "/api/resend") return json(res, 200, await auth.resend(b));
  if (path === "/api/verify") { const { token } = auth.verifyOtp(b); setCookie(res, token, 604800); return json(res, 200, { ok: true }); }
  if (path === "/api/login") { const { token } = await auth.login(b); setCookie(res, token, 604800); return json(res, 200, { ok: true }); }
  if (path === "/api/logout") { auth.logout(cookieToken(req)); setCookie(res, "", 0); return json(res, 200, { ok: true }); }
  throw new auth.HttpError(404, "Not found");
}

createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://x").pathname;
    if (path.startsWith("/api/")) return await api(req, res, path);
    const file = normalize(join(pub, path === "/" ? "index.html" : path));
    if (!file.startsWith(pub)) return json(res, 403, { error: "Forbidden" });
    const data = await readFile(file).catch(() => null);
    if (!data) return json(res, 404, { error: "Not found" });
    res.writeHead(200, { "Content-Type": types[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch (e) {
    if (e instanceof auth.HttpError) return json(res, e.status, { error: e.message, ...e.extra });
    console.error(e); json(res, 500, { error: "Server error" });
  }
}).listen(PORT, HOST, () => console.log(`Server running: http://localhost:${PORT}`));
