import { createServer } from "node:http";
import { readFile, writeFile, unlink, mkdir } from "node:fs/promises";
import { join, normalize, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as auth from "./auth.js";
import { db, dataDir } from "./db.js";
import * as jobs from "./jobs.js";
import * as presence from "./presence.js";
import { COUNTRIES } from "./phone.js";
import { addClient } from "./events.js";
import https from "node:https";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

const pub = join(dirname(fileURLToPath(import.meta.url)), "..", "public");     // src/public
const PORT = Number(process.env.PORT || 3000), HOST = process.env.HOST || "::";
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

const AVATAR_DIR = join(dataDir, "uploads", "avatars");
const MAX_AVATAR = 300_000;
async function rawBody(req, max) {
  let n = 0, chunks = [];
  for await (const c of req) { n += c.length; if (n > max) throw new auth.HttpError(413, "Image too large", "image_too_large"); chunks.push(c); }
  return Buffer.concat(chunks);
}
const cookieToken = (req) => /(?:^|;\s*)sid=([a-f0-9]+)/.exec(req.headers.cookie || "")?.[1];
// maxAge undefined -> a session cookie (gone when the browser closes); 0 -> delete it
const setCookie = (res, token, maxAge) =>
  res.setHeader("Set-Cookie", `sid=${token}; HttpOnly; SameSite=Lax; Path=/${maxAge === undefined ? "" : `; Max-Age=${maxAge}`}`);
const json = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
async function body(req) {
  let n = 0, chunks = [];
  for await (const c of req) { n += c.length; if (n > 20_000) throw new auth.HttpError(413, "Too large", "too_large"); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || "{}"); } catch { throw new auth.HttpError(400, "Bad JSON", "bad_json"); }
}

// Simple per-IP limiter on auth endpoints.
const hits = new Map();
const limited = (ip, max) => { const k = ip + max, t = Date.now(), a = (hits.get(k) || []).filter((x) => t - x < 60_000); a.push(t); hits.set(k, a); return a.length > max; };

async function api(req, res, path) {
  const isAuth = /^\/api\/(signup|login|forgot|logout)$/.test(path);
  if (req.method === "POST" && limited(req.socket.remoteAddress, isAuth ? 20 : 240)) throw new auth.HttpError(429, "Too many requests. Try again in a minute.", "rate_limited");
  if (req.method === "GET" && path === "/api/countries") return json(res, 200, { countries: COUNTRIES });   // calling code + example mobile number per country, for the sign-up form
  if (req.method === "GET" && path === "/api/me") {
    const u = auth.userFromToken(cookieToken(req));
    return u ? json(res, 200, { user: u }) : json(res, 401, { error: "Not logged in" });
  }
  // ---- app routes (login required) ----
  const appRoute = path === "/api/state" || path === "/api/events" || path === "/api/consent" || path === "/api/language" || path === "/api/presence" || path.startsWith("/api/jobs") || path.startsWith("/api/notifications");
  if (appRoute) {
    const u = auth.userFromToken(cookieToken(req));
    if (!u) throw new auth.HttpError(401, "Not logged in", "not_logged_in");
    if (!u.terms_accepted_at) throw new auth.HttpError(403, "Accept the terms first.", "terms_required");
    if (req.method === "GET" && path === "/api/state") return json(res, 200, jobs.getState(u));
    if (req.method === "GET" && path === "/api/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
      res.write("retry: 2000\n\n"); addClient(u.id, res); return;
    }
    const ph = /^\/api\/jobs\/photos\/(\d+)$/.exec(path);
    if (req.method === "GET" && ph) {
      const data = jobs.readJobPhoto(Number(ph[1]));
      if (!data) throw new auth.HttpError(404, "No photo", "not_found");
      res.writeHead(200, { "Content-Type": "image/jpeg", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600" });
      return res.end(data);
    }
    const up = /^\/api\/jobs\/(\d+)\/photos$/.exec(path);
    if (req.method === "POST" && up) return json(res, 200, { ok: true, ...jobs.addJobPhoto(u, Number(up[1]), await rawBody(req, 400_000)) });
    const m = /^\/api\/jobs\/(\d+)(?:\/(apply|cancel|accept|complete|rate))?$/.exec(path);
    if (req.method === "DELETE" && m && !m[2]) { jobs.deleteJob(u, Number(m[1])); return json(res, 200, { ok: true }); }
    if (req.method === "POST") {
      const b = await body(req);
      if (path === "/api/jobs") return json(res, 200, { ok: true, ...jobs.createJob(u, b) });
      if (m?.[2] === "apply") { jobs.applyTo(u, Number(m[1]), b); return json(res, 200, { ok: true }); }
      if (m?.[2] === "cancel") { jobs.cancelApply(u, Number(m[1])); return json(res, 200, { ok: true }); }
      if (m?.[2] === "accept") { jobs.acceptApplicant(u, Number(m[1]), b); return json(res, 200, { ok: true }); }
      if (m?.[2] === "complete") { jobs.completeJob(u, Number(m[1])); return json(res, 200, { ok: true }); }
      if (m?.[2] === "rate") { jobs.rateJob(u, Number(m[1]), b); return json(res, 200, { ok: true }); }
      if (path === "/api/notifications/read") { jobs.markRead(u, b); return json(res, 200, { ok: true }); }
      if (path === "/api/consent") { jobs.setConsent(u, b); return json(res, 200, { ok: true }); }
      if (path === "/api/presence") { presence.setPresence(u, b); return json(res, 200, { ok: true }); }
      if (path === "/api/language") { jobs.setLanguage(u, b); return json(res, 200, { ok: true }); }
    }
    throw new auth.HttpError(404, "Not found", "not_found");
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
  if (path === "/api/session") {     // "Keep me signed in?" answer
    const tok = cookieToken(req);
    if (!auth.userFromToken(tok)) throw new auth.HttpError(401, "Not logged in", "not_logged_in");
    const secs = auth.setKeep(tok, b.keep === true);
    setCookie(res, tok, b.keep === true ? secs : undefined); return json(res, 200, { ok: true });
  }
  if (path === "/api/signup") { await auth.checkEmailDomain(b.email); const { token, recoveryCodes } = auth.signup(b); setCookie(res, token); return json(res, 200, { ok: true, recoveryCodes }); }
  if (path === "/api/forgot") { const { token, recoveryCodes } = auth.resetPassword(b); setCookie(res, token); return json(res, 200, { ok: true, recoveryCodes }); }
  if (path === "/api/login") { const { token } = auth.login(b); setCookie(res, token); return json(res, 200, { ok: true }); }
  if (path === "/api/logout") { const lu = auth.userFromToken(cookieToken(req)); if (lu) presence.clearPresence(lu.id); auth.logout(cookieToken(req)); setCookie(res, "", 0); return json(res, 200, { ok: true }); }
  throw new auth.HttpError(404, "Not found", "not_found");
}

let httpsPort = 0;   // set once the HTTPS listener is up
const handler = async (req, res) => {
  try {
    // Phones only allow location/camera/microphone on https:// pages: send any non-localhost visitor on plain http to https.
    const hostName = (req.headers.host || "").replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
    const viaHttpsProxy = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() === "https";   // e.g. a Cloudflare tunnel already serves https
    if (httpsPort && !req.socket.encrypted && !viaHttpsProxy && hostName && !["localhost", "127.0.0.1", "::1"].includes(hostName)) {
      res.writeHead(307, { Location: `https://${hostName.includes(":") ? `[${hostName}]` : hostName}:${httpsPort}${req.url}` });
      return res.end();
    }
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
};

createServer(handler).listen(PORT, HOST, () => {
  console.log(`Server running: http://localhost:${PORT}`);
  if (process.env.TEST_MODE === "1") console.log("TEST MODE is ON: signing up again with an existing email or phone replaces that account. Turn it off (TEST_MODE=0) to store data permanently.");
});

// Optional HTTPS (self-signed): phones only allow location and camera on https:// addresses.
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);
try {
  const dir = join(dirname(fileURLToPath(import.meta.url)), "data", "tls"), key = join(dir, "key.pem"), cert = join(dir, "cert.pem");
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === "IPv4" && !i.internal).map((i) => i.address);
  // The certificate must list this computer's current Wi-Fi addresses; make a new one whenever they change.
  const san = ["DNS:localhost", "IP:127.0.0.1", ...lan.map((a) => "IP:" + a)].join(","), marker = join(dir, "san.txt");
  if (!existsSync(key) || !existsSync(cert) || !existsSync(marker) || readFileSync(marker, "utf8") !== san) {
    mkdirSync(dir, { recursive: true });
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "365", "-subj", "/CN=Sathi Sewa", "-addext", "subjectAltName=" + san], { stdio: "ignore" });
    writeFileSync(marker, san);
  }
  https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, handler).listen(HTTPS_PORT, HOST, () => {
    httpsPort = HTTPS_PORT;
    console.log(`HTTPS (self-signed) running: https://localhost:${HTTPS_PORT}${lan[0] ? `  and  https://${lan[0]}:${HTTPS_PORT}` : ""}`);
    if (lan[0]) console.log(`\nOn a phone (same Wi-Fi) open:  http://${lan[0]}:${PORT}   (it switches to https automatically; accept the one-time warning)`);
  });
} catch (e) { console.log("HTTPS not started:", e.message.split("\n")[0]); }
