import { randomBytes, randomInt, scryptSync, createHash, timingSafeEqual } from "node:crypto";
import { db } from "./db.js";

const SESSION_MS = 7 * 24 * 3600 * 1000;
const sha = (s) => createHash("sha256").update(s).digest("hex");
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export class HttpError extends Error { constructor(status, msg, code, extra = {}) { super(msg); this.status = status; this.extra = { code, ...extra }; } }

export function normalizePhone(v) {
  const d = String(v || "").replace(/[\s-]/g, "").replace(/^\+?977/, "");
  return /^9[78]\d{8}$/.test(d) ? "+977" + d : null;
}
const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;

function hashPassword(pw) { const s = randomBytes(16).toString("hex"); return s + ":" + scryptSync(pw, s, 64).toString("hex"); }
// Recovery code: 16 chars from an unambiguous alphabet (80 bits), shown as XXXX-XXXX-XXXX-XXXX.
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newRecoveryCode() { let c = ""; for (let i = 0; i < 16; i++) c += ALPHA[randomInt(ALPHA.length)]; return c.match(/.{4}/g).join("-"); }
const cleanCode = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const DUMMY = hashPassword("dummy-for-timing");
function checkPassword(pw, stored) { const [s, h] = stored.split(":"); return same(scryptSync(pw, s, 64).toString("hex"), h); }

export function signup({ name, email, phone, password, language }) {
  name = String(name || "").trim(); email = String(email || "").trim().toLowerCase();
  const p = normalizePhone(phone);
  if (name.length < 2 || name.length > 60) throw new HttpError(400, "Enter your name.", "invalid_name");
  if (!validEmail(email)) throw new HttpError(400, "Enter a valid email address.", "invalid_email");
  if (!p) throw new HttpError(400, "Enter a valid Nepal mobile number.", "invalid_phone");
  if (typeof password !== "string" || password.length < 8 || password.length > 200) throw new HttpError(400, "Password must be at least 8 characters.", "weak_password");
  if (db.prepare("SELECT 1 FROM users WHERE email=?").get(email)) throw new HttpError(409, "An account with this email already exists.", "email_taken");
  if (db.prepare("SELECT 1 FROM users WHERE phone=?").get(p)) throw new HttpError(409, "This phone number is already registered.", "phone_taken");
  const recoveryCode = newRecoveryCode();
  const r = db.prepare("INSERT INTO users(email,password_hash,display_name,phone,language,recovery_hash) VALUES(?,?,?,?,?,?)").run(email, hashPassword(password), name, p, language === "ne" ? "ne" : "en", hashPassword(cleanCode(recoveryCode)));
  return { ...newSession(Number(r.lastInsertRowid)), recoveryCode };
}

export function login({ email, password }) {
  email = String(email || "").trim().toLowerCase();
  const user = db.prepare("SELECT * FROM users WHERE email=?").get(email);
  if (!user || typeof password !== "string" || !checkPassword(password, user.password_hash)) throw new HttpError(401, "Wrong email or password.", "bad_credentials");
  if (user.status === "suspended") throw new HttpError(403, "This account is suspended.", "suspended");
  return newSession(user.id);
}

export function resetPassword({ email, recoveryCode, newPassword }) {
  email = String(email || "").trim().toLowerCase();
  if (typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 200) throw new HttpError(400, "Password must be at least 8 characters.", "weak_password");
  const user = db.prepare("SELECT * FROM users WHERE email=?").get(email);
  if (user?.recovery_locked_until && new Date(user.recovery_locked_until) > new Date()) throw new HttpError(429, "Too many attempts. Try later.", "recovery_locked");
  const ok = checkPassword(cleanCode(recoveryCode), user?.recovery_hash || DUMMY) && !!user?.recovery_hash;
  if (!ok) {   // same answer whether or not the email exists
    if (user) {
      const failed = user.recovery_failed + 1;
      db.prepare("UPDATE users SET recovery_failed=?, recovery_locked_until=? WHERE id=?")
        .run(failed >= 5 ? 0 : failed, failed >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null, user.id);
    }
    throw new HttpError(400, "Email or recovery code is wrong.", "recovery_failed");
  }
  const code = newRecoveryCode();          // the used code is replaced
  db.prepare("UPDATE users SET password_hash=?, recovery_hash=?, recovery_failed=0, recovery_locked_until=NULL WHERE id=?")
    .run(hashPassword(newPassword), hashPassword(cleanCode(code)), user.id);
  db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);   // log out every old session
  return { ...newSession(user.id), recoveryCode: code };
}

function newSession(userId) {
  const token = randomBytes(32).toString("hex");
  db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)").run(sha(token), userId, new Date(Date.now() + SESSION_MS).toISOString());
  return { token };
}
export function userFromToken(token) {
  if (!token) return null;
  const s = db.prepare("SELECT user_id, expires_at FROM sessions WHERE token_hash=?").get(sha(token));
  if (!s || new Date(s.expires_at) < new Date()) return null;
  return db.prepare("SELECT id,email,display_name,phone,language,avatar_url FROM users WHERE id=? AND status='active'").get(s.user_id) || null;
}
export const logout = (token) => token && db.prepare("DELETE FROM sessions WHERE token_hash=?").run(sha(token));
