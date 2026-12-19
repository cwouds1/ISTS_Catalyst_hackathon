import { createServer } from "node:http";
import { readFile, writeFile, unlink, mkdir } from "node:fs/promises";
import { join, normalize, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as auth from "./auth.js";
import { db } from "./db.js";

const pub = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public");
const PORT = Number(process.env.PORT || 3000), HOST = process.env.HOST || "::";
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };

const AVATAR_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "uploads", "avatars");
const MAX_AVATAR = 300_000;
async function rawBody(req, max) {
  let n = 0, chunks = [];
  for await (const c of req) { n += c.length; if (n > max) throw new auth.HttpError(413, "Image too large", "image_too_large"); chunks.push(c); }
  return Buffer.concat(chunks);
}
const cookieToken = (req) => /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || "")?.[1];
const setCookie = (res, token, maxAge) =>
  res.setHeader("Set-Cookie", `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`);
const json = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
async function body(req) {
  let n = 0, chunks = [];
  for await (const c of req) { n += c.length; if (n > 20_000) throw new auth.HttpError(413, "Too large", "too_large"); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || "{}"); } catch { throw new auth.HttpError(400, "Bad JSON", "bad_json"); }
}

// Simple per-IP limiter on auth endpoints.
const hits = new Map();
const limited = (ip) => { const t = Date.now(), a = (hits.get(ip) || []).filter((x) => t - x < 60_000); a.push(t); hits.set(ip, a); return a.length > 20; };

async function api(req, res, path) {
  if (req.method === "POST" && limited(req.socket.remoteAddress)) throw new auth.HttpError(429, "Too many requests. Try again in a minute.", "rate_limited");
  if (req.method === "GET" && path === "/api/me") {
    const u = auth.userFromToken(cookieToken(req));
    return u ? json(res, 200, { user: u }) : json(res, 401, { error: "Not logged in" });
  }
  const me = path.startsWith("/api/avatar") ? auth.userFromToken(cookieToken(req)) : null;
  if (path.startsWith("/api/avatar") && !me) throw new auth.HttpError(401, "Not logged in", "not_logged_in");
  const avatarFile = (id) => join(AVATAR_DIR, id + ".jpg");
  // Photos are visible to logged-in users only.
  if (req.method === "GET" && /^\/api\/avatar\/\d+$/.test(path)) {
    const data = await readFile(avatarFile(path.split("/").pop())).catch(() => null);
    if (!data) throw new auth.HttpError(404, "No photo", "not_found");
    res.writeHead(200, { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=60" });
    return res.end(data);
  }
  if (req.method === "POST" && path === "/api/avatar") {
    const img = await rawBody(req, MAX_AVATAR);
    if (img.length < 100 || img[0] !== 0xff || img[1] !== 0xd8 || img[2] !== 0xff) throw new auth.HttpError(400, "Not a JPEG image", "bad_image");
    await mkdir(AVATAR_DIR, { recursive: true });
    await writeFile(avatarFile(me.id), img);
    const url = `/api/avatar/${me.id}?v=${Date.now()}`;
    db.prepare("UPDATE users SET avatar_url=? WHERE id=?").run(url, me.id);
    return json(res, 200, { ok: true, avatar_url: url });
  }
  if (req.method === "DELETE" && path === "/api/avatar") {
    await unlink(avatarFile(me.id)).catch(() => {});
    db.prepare("UPDATE users SET avatar_url=NULL WHERE id=?").run(me.id);
    return json(res, 200, { ok: true });
  }
  if (req.method !== "POST") throw new auth.HttpError(404, "Not found", "not_found");
  const b = await body(req);
  if (path === "/api/terms") {
    const u = auth.userFromToken(cookieToken(req));
    if (!u) throw new auth.HttpError(401, "Not logged in", "not_logged_in");
    auth.acceptTerms(u.id, b); return json(res, 200, { ok: true });
  }
  if (path === "/api/signup") { const { token, recoveryCodes } = auth.signup(b); setCookie(res, token, 604800); return json(res, 200, { ok: true, recoveryCodes }); }
  if (path === "/api/forgot") { const { token, recoveryCodes } = auth.resetPassword(b); setCookie(res, token, 604800); return json(res, 200, { ok: true, recoveryCodes }); }
  if (path === "/api/login") { const { token } = auth.login(b); setCookie(res, token, 604800); return json(res, 200, { ok: true }); }
  if (path === "/api/logout") { auth.logout(cookieToken(req)); setCookie(res, "", 0); return json(res, 200, { ok: true }); }
  throw new auth.HttpError(404, "Not found", "not_found");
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
}).listen(PORT, HOST, () => {
  console.log(`Server running: http://localhost:${PORT}`);
  if (process.env.TEST_MODE === "1") console.log("TEST MODE is ON: signing up again with an existing email or phone replaces that account. Turn it off (TEST_MODE=0) to store data permanently.");
});
