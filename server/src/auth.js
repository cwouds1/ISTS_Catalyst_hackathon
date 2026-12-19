import { randomBytes, randomInt, scryptSync, createHmac, createHash, timingSafeEqual } from "node:crypto";
import { db } from "./db.js";
import { sendOtp } from "./mail.js";

const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString("hex"); // dev fallback
const OTP_TTL_MS = 10 * 60 * 1000, RESEND_MS = 30 * 1000, MAX_ATTEMPTS = 5;
const SESSION_MS = 7 * 24 * 3600 * 1000;
const now = () => new Date().toISOString();
const sha = (s) => createHash("sha256").update(s).digest("hex");
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export class HttpError extends Error { constructor(status, msg, extra = {}) { super(msg); this.status = status; this.extra = extra; } }

export function normalizePhone(v) {
  const d = String(v || "").replace(/[\s-]/g, "").replace(/^\+?977/, "");
  return /^9[78]\d{8}$/.test(d) ? "+977" + d : null;
}
const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;

function hashPassword(pw) { const s = randomBytes(16).toString("hex"); return s + ":" + scryptSync(pw, s, 64).toString("hex"); }
function checkPassword(pw, stored) { const [s, h] = stored.split(":"); return same(scryptSync(pw, s, 64).toString("hex"), h); }
const codeHash = (uid, code) => createHmac("sha256", SECRET).update(uid + ":" + code).digest("hex");

async function issueOtp(user) {
  const row = db.prepare("SELECT sent_at FROM email_otps WHERE user_id=?").get(user.id);
  if (row && Date.now() - new Date(row.sent_at + "Z").getTime() < RESEND_MS)
    throw new HttpError(429, "Please wait 30 seconds before requesting another code.");
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  db.prepare(`INSERT INTO email_otps(user_id,code_hash,expires_at,attempts,sent_at) VALUES(?,?,?,0,datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash, expires_at=excluded.expires_at, attempts=0, sent_at=excluded.sent_at`)
    .run(user.id, codeHash(user.id, code), new Date(Date.now() + OTP_TTL_MS).toISOString());
  await sendOtp(user.email, code);
}

export async function signup({ name, email, phone, password }) {
  name = String(name || "").trim(); email = String(email || "").trim().toLowerCase();
  const p = normalizePhone(phone);
  if (name.length < 2 || name.length > 60) throw new HttpError(400, "Enter your name.");
  if (!validEmail(email)) throw new HttpError(400, "Enter a valid email address.");
  if (!p) throw new HttpError(400, "Enter a valid Nepal mobile number.");
  if (typeof password !== "string" || password.length < 8 || password.length > 200) throw new HttpError(400, "Password must be at least 8 characters.");
  const existing = db.prepare("SELECT * FROM users WHERE email=?").get(email);
  if (existing && existing.email_verified) throw new HttpError(409, "An account with this email already exists.");
  if (db.prepare("SELECT 1 FROM users WHERE phone=? AND email<>?").get(p, email)) throw new HttpError(409, "This phone number is already registered.");
  let user = existing;
  if (existing) { // unverified retry: update details, resend code
    db.prepare("UPDATE users SET display_name=?, phone=?, password_hash=? WHERE id=?").run(name, p, hashPassword(password), existing.id);
  } else {
    const r = db.prepare("INSERT INTO users(email,password_hash,display_name,phone) VALUES(?,?,?,?)").run(email, hashPassword(password), name, p);
    user = { id: Number(r.lastInsertRowid), email };
  }
  await issueOtp(user);
  return { needsVerification: true, email };
}

export function verifyOtp({ email, code }) {
  email = String(email || "").trim().toLowerCase(); code = String(code || "").trim();
  const user = db.prepare("SELECT * FROM users WHERE email=?").get(email);
  const otp = user && db.prepare("SELECT * FROM email_otps WHERE user_id=?").get(user.id);
  if (!otp) throw new HttpError(400, "No active code. Request a new one.");
  if (otp.attempts >= MAX_ATTEMPTS) { db.prepare("DELETE FROM email_otps WHERE user_id=?").run(user.id); throw new HttpError(429, "Too many wrong attempts. Request a new code."); }
  if (new Date(otp.expires_at) < new Date()) throw new HttpError(400, "Code expired. Request a new one.");
  if (!/^\d{6}$/.test(code) || !same(codeHash(user.id, code), otp.code_hash)) {
    db.prepare("UPDATE email_otps SET attempts=attempts+1 WHERE user_id=?").run(user.id);
    throw new HttpError(400, "Wrong code.", { attemptsLeft: MAX_ATTEMPTS - otp.attempts - 1 });
  }
  db.prepare("UPDATE users SET email_verified=1 WHERE id=?").run(user.id);
  db.prepare("DELETE FROM email_otps WHERE user_id=?").run(user.id);
  return newSession(user.id);
}

export async function resend({ email }) {
  email = String(email || "").trim().toLowerCase();
  const user = db.prepare("SELECT * FROM users WHERE email=? AND email_verified=0").get(email);
  if (user) await issueOtp(user);          // same reply either way: don't reveal which emails exist
  return { ok: true };
}

export async function login({ email, password }) {
  email = String(email || "").trim().toLowerCase();
  const user = db.prepare("SELECT * FROM users WHERE email=?").get(email);
  if (!user || typeof password !== "string" || !checkPassword(password, user.password_hash)) throw new HttpError(401, "Wrong email or password.");
  if (user.status === "suspended") throw new HttpError(403, "This account is suspended.");
  if (!user.email_verified) { try { await issueOtp(user); } catch (e) { if (e.status !== 429) throw e; } throw new HttpError(403, "Please verify your email.", { needsVerification: true, email }); }
  return newSession(user.id);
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
  return db.prepare("SELECT id,email,display_name,phone,email_verified,language FROM users WHERE id=? AND status='active'").get(s.user_id) || null;
}
export const logout = (token) => token && db.prepare("DELETE FROM sessions WHERE token_hash=?").run(sha(token));
