// A live, human-readable copy of the users in server/data/users.json.
// SQLite stays the source of truth (jobs, ratings and logins depend on it); this file is rewritten automatically after
// every change that could touch a user, so it always matches. Passwords and recovery codes are NEVER written to it.
import { writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { db, dataDir } from "./db.js";

export const USERS_JSON = join(dataDir, "users.json");
let timer = null, last = "";

function snapshot() {
  const rows = db.prepare(`SELECT u.id, u.display_name, u.email, u.phone, u.share_phone, u.date_of_birth, u.language, u.avatar_url,
      u.completed_count, u.rating_sum, u.rating_count, u.terms_accepted_at, u.created_at,
      (SELECT COUNT(*) FROM tasks t WHERE t.creator_id = u.id AND t.status <> 'DELETED') AS jobs_posted,
      (SELECT COUNT(*) FROM applications a WHERE a.worker_id = u.id AND a.status <> 'WITHDRAWN') AS jobs_applied
    FROM users u ORDER BY u.id`).all();
  return rows.map((u) => ({
    id: u.id, name: u.display_name, email: u.email, phone: u.phone, sharePhone: !!u.share_phone, dateOfBirth: u.date_of_birth,
    language: u.language, photo: u.avatar_url, termsAcceptedAt: u.terms_accepted_at, joinedAt: u.created_at,
    rating: u.rating_count ? Math.round((u.rating_sum / u.rating_count) * 10) / 10 : null, ratingCount: u.rating_count,
    jobsDone: u.completed_count, jobsPosted: u.jobs_posted, jobsApplied: u.jobs_applied,
  }));
}
export function writeUsersJsonNow() {
  clearTimeout(timer); timer = null;
  try {
    const users = snapshot(), body = JSON.stringify(users);
    if (body === last) return;                                   // nothing changed: leave the file alone
    last = body;
    mkdirSync(dataDir, { recursive: true });
    const tmp = USERS_JSON + ".tmp";                             // write then rename, so the file is never half-written
    writeFileSync(tmp, JSON.stringify({ updatedAt: new Date().toISOString(), count: users.length, users }, null, 2) + "\n");
    renameSync(tmp, USERS_JSON);
  } catch (e) { console.error("users.json:", e.message); }
}
// Many changes in a burst (e.g. signup + terms) become one write.
export function scheduleUsersJson() { if (!timer) timer = setTimeout(writeUsersJsonNow, 150); }
