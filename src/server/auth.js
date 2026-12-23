import { randomBytes, randomInt, scryptSync, createHash, timingSafeEqual } from "node:crypto";
import { db, dataDir } from "./db.js";
import { unlinkSync } from "node:fs";
import dns from "node:dns/promises";
import { normalizePhone, knownCountry } from "./phone.js";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SESSION_MS = 12 * 3600 * 1000;            // default: until the browser closes (max 12 h)
const KEEP_MS = 30 * 24 * 3600 * 1000;          // "keep me signed in"
const sha = (s) => createHash("sha256").update(s).digest("hex");
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export class HttpError extends Error { constructor(status, msg, code, extra = {}) { super(msg); this.status = status; this.extra = { code, ...extra }; } }

const validEmail = (v) => /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(v) && v.length <= 254 && !v.includes("..");
// The email's domain must really exist and be able to receive mail (it has MX or address records). If DNS itself can't be reached, don't block sign-up.
export async function checkEmailDomain(email) {
  const domain = String(email || "").trim().toLowerCase().split("@")[1];
  if (!validEmail(String(email || "").trim().toLowerCase()) || !domain) throw new HttpError(400, "Enter a valid email address.", "invalid_email");
  const gone = (e) => e && (e.code === "ENOTFOUND" || e.code === "ENODATA" || e.code === "NXDOMAIN");
  const within = (p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("dns timeout"), { code: "ETIMEOUT" })), 4000))]);
  try { if ((await within(dns.resolveMx(domain))).length) return; } catch (e) { if (!gone(e)) return; }
  try { await within(dns.resolve4(domain)); return; } catch (e) { if (!gone(e)) return; }
  try { await within(dns.resolve6(domain)); return; } catch (e) { if (!gone(e)) return; }
  throw new HttpError(400, "Enter a valid email address.", "invalid_email");
}

function hashPassword(pw) { const s = randomBytes(16).toString("hex"); return s + ":" + scryptSync(pw, s, 64).toString("hex"); }
// Recovery codes: 5 codes of 5 characters (e.g. ABCD1). Any ONE resets the password; a reset issues a fresh set of 5.
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ123456789";
const newRecoveryCodes = () => Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => ALPHA[randomInt(ALPHA.length)]).join(""));
const cleanCode = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const hashCodes = (codes) => JSON.stringify(codes.map((c) => hashPassword(c)));
const parseHashes = (v) => { try { const a = JSON.parse(v); return Array.isArray(a) ? a : []; } catch { return v ? [v] : []; } };
const DUMMY = hashPassword("dummy-for-timing");
function checkPassword(pw, stored) { const [s, h] = stored.split(":"); return same(scryptSync(pw, s, 64).toString("hex"), h); }

// TEST_MODE=1 only: delete any account that uses this email or phone (and its photo), so the same details can be entered again.
const AVATARS = join(dataDir, "uploads", "avatars");
function replaceExisting(email, phone) {
  for (const u of db.prepare("SELECT id FROM users WHERE email=? OR phone=?").all(email, phone)) {
    try {
      db.exec("BEGIN");
      for (const r of db.prepare("SELECT ratee_id, score FROM ratings WHERE rater_id=? AND ratee_id<>?").all(u.id, u.id))   // take this person's ratings back out of other people's averages
        db.prepare("UPDATE users SET rating_sum = rating_sum - ?, rating_count = rating_count - 1 WHERE id=?").run(r.score, r.ratee_id);
      db.prepare("DELETE FROM ratings WHERE rater_id=? OR ratee_id=? OR task_id IN (SELECT id FROM tasks WHERE creator_id=?)").run(u.id, u.id, u.id);
      db.prepare("DELETE FROM notifications WHERE user_id=? OR task_id IN (SELECT id FROM tasks WHERE creator_id=?)").run(u.id, u.id);
      db.prepare("DELETE FROM applications WHERE worker_id=? OR task_id IN (SELECT id FROM tasks WHERE creator_id=?)").run(u.id, u.id);
      db.prepare("UPDATE tasks SET assigned_worker_id=NULL WHERE assigned_worker_id=?").run(u.id);
      db.prepare("DELETE FROM tasks WHERE creator_id=?").run(u.id);
      db.prepare("DELETE FROM users WHERE id=?").run(u.id);
      db.exec("COMMIT");
      try { unlinkSync(join(AVATARS, u.id + ".jpg")); } catch {}
    } catch { try { db.exec("ROLLBACK"); } catch {} }
  }
}

const MIN_AGE = 16;
// Returns the normalised YYYY-MM-DD, or throws. Must be a real past date and the person must be at least 16.
function checkDob(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ""));
  if (!m) throw new HttpError(400, "Enter a valid date of birth.", "invalid_dob");
  const [y, mo, d] = [+m[1], +m[2], +m[3]], dt = new Date(Date.UTC(y, mo - 1, d)), now = new Date();
  if (y < 1900 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || dt > now)
    throw new HttpError(400, "Enter a valid date of birth.", "invalid_dob");
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() < mo - 1 || (now.getUTCMonth() === mo - 1 && now.getUTCDate() < d)) age--;
  if (age < MIN_AGE) throw new HttpError(400, "You must be at least 16 years old.", "under_age");
  return v;
}

export function acceptTerms(userId, { accept, over16 }) {
  if (accept !== true || over16 !== true) throw new HttpError(400, "Tick both boxes to continue.", "terms_required");
  db.prepare("UPDATE users SET terms_accepted_at=datetime('now') WHERE id=?").run(userId);
}

export function signup({ name, email, phone, country, password, language, dateOfBirth }) {
  name = String(name || "").trim(); email = String(email || "").trim().toLowerCase();
  if (!knownCountry(country)) throw new HttpError(400, "Choose your country.", "invalid_country");
  country = country.toLowerCase();
  const p = normalizePhone(country, phone);
  if (name.length < 2 || name.length > 60) throw new HttpError(400, "Enter your name.", "invalid_name");
  if (!validEmail(email)) throw new HttpError(400, "Enter a valid email address.", "invalid_email");
  if (!p) throw new HttpError(400, "Enter a valid mobile number for your country.", "invalid_phone");
  if (typeof password !== "string" || password.length < 8 || password.length > 200) throw new HttpError(400, "Password must be at least 8 characters.", "weak_password");
  const dob = checkDob(dateOfBirth);
  if (process.env.TEST_MODE === "1") replaceExisting(email, p);   // test only: re-registering replaces the old account
  if (db.prepare("SELECT 1 FROM users WHERE email=?").get(email)) throw new HttpError(409, "An account with this email already exists.", "email_taken");
  if (db.prepare("SELECT 1 FROM users WHERE phone=?").get(p)) throw new HttpError(409, "This phone number is already registered.", "phone_taken");
  const recoveryCodes = newRecoveryCodes();
  const r = db.prepare("INSERT INTO users(email,password_hash,display_name,phone,country_code,language,recovery_hash,date_of_birth) VALUES(?,?,?,?,?,?,?,?)").run(email, hashPassword(password), name, p, country, language === "ne" ? "ne" : "en", hashCodes(recoveryCodes), dob);
  return { ...newSession(Number(r.lastInsertRowid)), recoveryCodes };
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
  const given = cleanCode(recoveryCode), hashes = parseHashes(user?.recovery_hash);
  let ok = false;                                    // always check 5 hashes so timing doesn't reveal the email
  for (let i = 0; i < 5; i++) if (given.length === 5 && checkPassword(given, hashes[i] || DUMMY) && hashes[i]) ok = true;
  if (!ok) {   // same answer whether or not the email exists
    if (user) {
      const failed = user.recovery_failed + 1;
      db.prepare("UPDATE users SET recovery_failed=?, recovery_locked_until=? WHERE id=?")
        .run(failed >= 5 ? 0 : failed, failed >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null, user.id);
    }
    throw new HttpError(400, "Email or recovery code is wrong.", "recovery_failed");
  }
  const codes = newRecoveryCodes();         // a fresh set replaces the old one
  db.prepare("UPDATE users SET password_hash=?, recovery_hash=?, recovery_failed=0, recovery_locked_until=NULL WHERE id=?")
    .run(hashPassword(newPassword), hashCodes(codes), user.id);
  db.prepare("DELETE FROM sessions WHERE user_id=?").run(user.id);   // log out every old session
  return { ...newSession(user.id), recoveryCodes: codes };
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
  return db.prepare("SELECT id,email,display_name,phone,language,avatar_url,date_of_birth,terms_accepted_at,share_phone FROM users WHERE id=? AND status='active'").get(s.user_id) || null;
}
export function setKeep(token, keep) {
  const ms = keep ? KEEP_MS : SESSION_MS;
  db.prepare("UPDATE sessions SET expires_at=? WHERE token_hash=?").run(new Date(Date.now() + ms).toISOString(), sha(token));
  return Math.floor(ms / 1000);
}
export const logout = (token) => token && db.prepare("DELETE FROM sessions WHERE token_hash=?").run(sha(token));
