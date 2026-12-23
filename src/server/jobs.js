import { db, dataDir } from "./db.js";
import { HttpError } from "./auth.js";
import { notifyUsers, notifyAll } from "./events.js";
import { join } from "node:path";
import { approx } from "./geo.js";
import * as presence from "./presence.js";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";

const CATS = new Set(["cleaning", "delivery", "moving", "repairs", "gardening", "tutoring", "other"]);
const PAY = new Set(["fixed", "hourly", "negotiable"]);
const bad = (code = "invalid_job") => new HttpError(400, "Please check the job details.", code);
const ageOf = (dob) => {
  if (!dob) return null;
  const [y, m, d] = dob.split("-").map(Number), n = new Date();
  let a = n.getUTCFullYear() - y;
  if (n.getUTCMonth() < m - 1 || (n.getUTCMonth() === m - 1 && n.getUTCDate() < d)) a--;
  return a;
};
const rating = (u) => (u.rating_count ? Math.round((u.rating_sum / u.rating_count) * 10) / 10 : null);
const coord = (v, lim) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= lim ? Math.round(v * 1e5) / 1e5 : null);
const cc = (v) => (typeof v === "string" && /^[a-z]{2}$/i.test(v) ? v.toLowerCase() : null);
const text = (v, min, max) => { const s = String(v ?? "").trim(); return s.length >= min && s.length <= max ? s : null; };
const tx = (fn) => { db.exec("BEGIN IMMEDIATE"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } };

const JOB = `SELECT t.*, c.slug AS cat, u.display_name AS creator_name FROM tasks t
  JOIN categories c ON c.id = t.category_id JOIN users u ON u.id = t.creator_id`;
const toJob = (t) => ({ id: t.id, title: t.title, desc: t.description, cat: t.cat, pay: t.pay_amount_npr, payType: t.pay_type,
  dest: t.destination_text, notes: t.notes || "", req: t.requirements || "", minutes: t.est_duration_min,
  closesAt: Date.parse(t.apply_deadline), status: t.status, creatorName: t.creator_name,
  creatorId: t.creator_id, cc: t.country_code || null, loc: t.public_lat != null && t.public_lng != null ? { lat: t.public_lat, lng: t.public_lng } : null,   // approximate spot only
  photos: db.prepare("SELECT id FROM task_photos WHERE task_id=? ORDER BY id").all(t.id).map((p) => `/api/jobs/photos/${p.id}`) });

// Contact details are included ONLY for the two people of an accepted job, and phone only if its owner consented.
const person = (u, lat, lng, you) => ({ name: u.display_name, age: ageOf(u.date_of_birth), phoneShared: !!u.share_phone,
  phone: u.share_phone ? u.phone : null, lat: lat ?? null, lng: lng ?? null, you: you && you.lat != null && you.lng != null ? { lat: you.lat, lng: you.lng } : null });
const stats = (u) => ({ userId: u.id, name: u.display_name, age: ageOf(u.date_of_birth), rating: rating(u), completed: u.completed_count });

export function getState(user) {
  const mine = db.prepare(`${JOB} WHERE t.creator_id=? AND t.status NOT IN ('DELETED','CANCELLED','COMPLETED') ORDER BY t.id`).all(user.id).map((t) => {
    const apps = db.prepare(`SELECT a.id AS app_id, a.status AS app_status, a.created_at AS applied_at, a.applicant_lat, a.applicant_lng, u.* FROM applications a
      JOIN users u ON u.id = a.worker_id WHERE a.task_id=? AND a.status IN ('APPLIED','ACCEPTED') ORDER BY a.id`).all(t.id);
    const applicants = apps.map((a) => ({ appId: a.app_id, status: a.app_status, appliedAt: a.applied_at, ...stats(a), loc: approx(a.applicant_lat, a.applicant_lng, "a" + a.id) }));
    const acc = apps.find((a) => a.app_status === "ACCEPTED");
    return { ...toJob(t), applicants, partner: acc ? person(acc, presence.liveOf(acc.id)?.lat ?? acc.applicant_lat, presence.liveOf(acc.id)?.lng ?? acc.applicant_lng, { lat: t.exact_lat ?? t.creator_lat, lng: t.exact_lng ?? t.creator_lng }) : null };
  });
  const now = new Date().toISOString();
  const open = db.prepare(`${JOB} WHERE t.status='OPEN' AND t.creator_id<>? AND t.apply_deadline>? ORDER BY t.id`).all(user.id, now).map((t) => {
    const a = db.prepare("SELECT status FROM applications WHERE task_id=? AND worker_id=?").get(t.id, user.id);
    return { ...toJob(t), myStatus: a && a.status !== "WITHDRAWN" ? a.status : null };
  });
  const applied = db.prepare(`SELECT a.id AS app_id, a.status AS my_status, a.applicant_lat AS my_lat, a.applicant_lng AS my_lng, t.id AS tid FROM applications a JOIN tasks t ON t.id = a.task_id
    WHERE a.worker_id=? AND a.status IN ('APPLIED','ACCEPTED','NOT_SELECTED') AND t.status NOT IN ('DELETED','CANCELLED','COMPLETED') ORDER BY a.id`).all(user.id).map((a) => {
    const t = db.prepare(`${JOB} WHERE t.id=?`).get(a.tid);
    const creator = db.prepare("SELECT * FROM users WHERE id=?").get(t.creator_id);
    // once I am accepted, the poster's real spot (where the job is) is shared so I can find the way there
    return { ...toJob(t), myStatus: a.my_status, partner: a.my_status === "ACCEPTED" ? person(creator, t.exact_lat ?? t.creator_lat, t.exact_lng ?? t.creator_lng, { lat: a.my_lat, lng: a.my_lng }) : null };
  });
  const notifications = db.prepare("SELECT id, type, task_id, data, created_at FROM notifications WHERE user_id=? AND is_read=0 ORDER BY id DESC LIMIT 20")
    .all(user.id).map((n) => ({ id: n.id, type: n.type, jobId: n.task_id, createdAt: n.created_at, ...JSON.parse(n.data || "{}") }));
  // Finished jobs this person took part in (as poster or as helper) and has not rated yet: they rate the other person.
  const toRate = db.prepare(`SELECT t.id, t.title, o.display_name AS name, o.avatar_url FROM tasks t
    JOIN users o ON o.id = CASE WHEN t.creator_id=? THEN t.assigned_worker_id ELSE t.creator_id END
    WHERE (t.creator_id=? OR t.assigned_worker_id=?) AND t.status='COMPLETED'
      AND NOT EXISTS (SELECT 1 FROM ratings r WHERE r.task_id=t.id AND r.rater_id=?) ORDER BY t.id`)
    .all(user.id, user.id, user.id, user.id).map((r) => ({ jobId: r.id, title: r.title, otherName: r.name, otherAvatar: r.avatar_url }));
  // This person's own overall rating (average of every rating received) and number of jobs done, for the account panel.
  const me = db.prepare("SELECT rating_sum, rating_count, completed_count FROM users WHERE id=?").get(user.id);
  const profile = { rating: me.rating_count ? Math.round((me.rating_sum / me.rating_count) * 10) / 10 : null, ratingCount: me.rating_count, completed: me.completed_count };
  // live position of the helper I accepted (only me, the poster, and only while the job is assigned)
  const live = db.prepare("SELECT t.id, t.assigned_worker_id AS wid, u.display_name AS name FROM tasks t JOIN users u ON u.id=t.assigned_worker_id WHERE t.creator_id=? AND t.status='ASSIGNED'")
    .all(user.id).map((r) => ({ r, l: presence.liveOf(r.wid) })).filter((x) => x.l).map(({ r, l }) => ({ jobId: r.id, userId: r.wid, name: r.name, lat: l.lat, lng: l.lng }));
  return { mine, open, applied, notifications, toRate, profile, people: presence.others(user.id), live };
}

const notify = (userId, type, taskId, data) =>
  db.prepare("INSERT INTO notifications(user_id,type,task_id,data) VALUES(?,?,?,?)").run(userId, type, taskId, JSON.stringify(data));
const clearApplicantNotes = (creatorId, appId) =>
  db.prepare("UPDATE notifications SET is_read=1 WHERE user_id=? AND type='job_applied' AND json_extract(data,'$.applicationId')=?").run(creatorId, appId);

export function createJob(user, b) {
  const title = text(b.title, 3, 100), desc = text(b.desc, 10, 2000), dest = text(b.dest, 1, 200);
  const notes = String(b.notes ?? "").trim(), req = String(b.req ?? "").trim();
  const minutes = Number(b.minutes), closeHours = Number(b.closeHours), pay = Number(b.pay);
  if (!title || !desc || !dest || notes.length > 500 || req.length > 500) throw bad();
  if (!CATS.has(b.cat) || !PAY.has(b.payType)) throw bad();
  if (!(Number.isInteger(minutes) && minutes >= 5 && minutes <= 1440)) throw bad();
  if (!(closeHours > 0 && closeHours <= 720)) throw bad();
  if (!(Number.isInteger(pay) && pay >= 0 && pay <= 10_000_000)) throw bad();
  const cat = db.prepare("SELECT id FROM categories WHERE slug=? AND prohibited=0").get(b.cat);
  if (!cat) throw bad();
  const here = coord(b.lat, 90) !== null && coord(b.lng, 180) !== null ? { lat: coord(b.lat, 90), lng: coord(b.lng, 180) } : null;
  const pub = here ? approx(here.lat, here.lng, "j" + user.id + ":" + Date.now()) : null;   // what other people see on their map
  const r = db.prepare(`INSERT INTO tasks(creator_id,title,description,category_id,est_duration_min,apply_deadline,pay_amount_npr,pay_type,destination_text,requirements,notes,exact_lat,exact_lng,public_lat,public_lng,country_code)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(user.id, title, desc, cat.id, minutes, new Date(Date.now() + closeHours * 3600_000).toISOString(), pay, b.payType, dest, req || null, notes || null,
    here?.lat ?? null, here?.lng ?? null, pub?.lat ?? null, pub?.lng ?? null, cc(b.cc));
  notifyAll();
  return { id: Number(r.lastInsertRowid) };
}

// ---- job photos: stored as files next to the database; any signed-in user can view them (they are part of the public job post)
const PHOTO_DIR = join(dataDir, "uploads", "jobs");
export function addJobPhoto(user, id, img) {
  if (img.length < 100 || img[0] !== 0xff || img[1] !== 0xd8 || img[2] !== 0xff) throw new HttpError(400, "Not a JPEG image", "bad_image");
  const t = db.prepare("SELECT status FROM tasks WHERE id=? AND creator_id=?").get(id, user.id);
  if (!t || t.status === "DELETED") throw new HttpError(404, "Job not found.", "not_found");
  if (db.prepare("SELECT COUNT(*) AS n FROM task_photos WHERE task_id=?").get(id).n >= 5) throw bad("photos");
  mkdirSync(PHOTO_DIR, { recursive: true });
  const r = db.prepare("INSERT INTO task_photos(task_id, path) VALUES(?, '')").run(id);
  const pid = Number(r.lastInsertRowid), file = `${pid}.jpg`;
  writeFileSync(join(PHOTO_DIR, file), img);
  db.prepare("UPDATE task_photos SET path=? WHERE id=?").run(file, pid);
  notifyAll();
  return { id: pid };
}
export function readJobPhoto(pid) {
  const p = db.prepare("SELECT p.path FROM task_photos p JOIN tasks t ON t.id=p.task_id WHERE p.id=? AND t.status<>'DELETED'").get(pid);
  if (!p || !p.path) return null;
  try { return readFileSync(join(PHOTO_DIR, p.path)); } catch { return null; }
}

export function deleteJob(user, id) {
  tx(() => {
    const t = db.prepare("SELECT * FROM tasks WHERE id=? AND creator_id=?").get(id, user.id);
    if (!t || t.status === "DELETED") throw new HttpError(404, "Job not found.", "not_found");
    if (t.status !== "OPEN") throw new HttpError(409, "Assigned jobs can't be deleted.", "assigned");
    db.prepare("UPDATE tasks SET status='DELETED', updated_at=datetime('now') WHERE id=?").run(id);
    db.prepare("UPDATE applications SET status='WITHDRAWN' WHERE task_id=? AND status='APPLIED'").run(id);
    db.prepare("UPDATE notifications SET is_read=1 WHERE task_id=? AND type='job_applied'").run(id);
  });
  notifyAll();
}

export function applyTo(user, id, b = {}) {
  const t = db.prepare("SELECT * FROM tasks WHERE id=?").get(id);
  if (!t || t.status === "DELETED") throw new HttpError(404, "Job not found.", "not_found");
  if (t.creator_id === user.id) throw new HttpError(403, "You can't apply to your own job.", "own_job");
  if (t.status !== "OPEN") throw new HttpError(409, "This job is no longer open.", "not_open");
  if (Date.parse(t.apply_deadline) <= Date.now()) throw new HttpError(409, "Applications are closed.", "closed");
  const lat = coord(b.lat, 90), lng = coord(b.lng, 180), place = lat !== null && lng !== null;
  const appId = tx(() => {
    const ex = db.prepare("SELECT id, status FROM applications WHERE task_id=? AND worker_id=?").get(id, user.id);
    if (ex && ex.status !== "WITHDRAWN") throw new HttpError(409, "You already applied.", "already_applied");
    if (ex) { db.prepare("UPDATE applications SET status='APPLIED', applicant_lat=?, applicant_lng=?, created_at=datetime('now') WHERE id=?").run(place ? lat : null, place ? lng : null, ex.id); return ex.id; }
    const r = db.prepare("INSERT INTO applications(task_id,worker_id,message,applicant_lat,applicant_lng) VALUES(?,?,?,?,?)")
      .run(id, user.id, "I would like to help with this job.", place ? lat : null, place ? lng : null);
    return Number(r.lastInsertRowid);
  });
  const me = db.prepare("SELECT * FROM users WHERE id=?").get(user.id);
  notify(t.creator_id, "job_applied", id, { jobTitle: t.title, applicationId: appId, applicant: stats(me) });
  notifyAll();
}

export function cancelApply(user, id) {
  const a = db.prepare("SELECT a.id, a.status, t.creator_id FROM applications a JOIN tasks t ON t.id=a.task_id WHERE a.task_id=? AND a.worker_id=?").get(id, user.id);
  if (!a || a.status === "WITHDRAWN") throw new HttpError(404, "Application not found.", "not_found");
  if (a.status === "ACCEPTED") throw new HttpError(409, "Already accepted.", "already_accepted");
  db.prepare("UPDATE applications SET status='WITHDRAWN' WHERE id=?").run(a.id);
  clearApplicantNotes(a.creator_id, a.id);
  notifyAll();
}

// One transaction: only one applicant can ever be accepted (the job must still be OPEN).
export function acceptApplicant(user, id, b = {}) {
  const lat = coord(b.lat, 90), lng = coord(b.lng, 180), place = lat !== null && lng !== null;
  const info = tx(() => {
    const t = db.prepare("SELECT * FROM tasks WHERE id=? AND creator_id=?").get(id, user.id);
    if (!t || t.status === "DELETED") throw new HttpError(404, "Job not found.", "not_found");
    if (t.status !== "OPEN") throw new HttpError(409, "This job is no longer open.", "not_open");
    const a = db.prepare("SELECT * FROM applications WHERE id=? AND task_id=? AND status='APPLIED'").get(Number(b.applicationId), id);
    if (!a) throw new HttpError(409, "This applicant is no longer available.", "application_gone");
    if (db.prepare("UPDATE tasks SET status='RESERVED', version=version+1 WHERE id=? AND status='OPEN'").run(id).changes !== 1) throw new HttpError(409, "This job is no longer open.", "not_open");
    db.prepare("UPDATE tasks SET status='ASSIGNED', assigned_worker_id=?, accepted_application_id=?, creator_lat=?, creator_lng=?, updated_at=datetime('now') WHERE id=?")
      .run(a.worker_id, a.id, place ? lat : null, place ? lng : null, id);
    db.prepare("UPDATE applications SET status='ACCEPTED' WHERE id=?").run(a.id);
    const others = db.prepare("SELECT worker_id FROM applications WHERE task_id=? AND status='APPLIED' AND id<>?").all(id, a.id).map((r) => r.worker_id);
    db.prepare("UPDATE applications SET status='NOT_SELECTED' WHERE task_id=? AND status='APPLIED' AND id<>?").run(id, a.id);
    db.prepare("UPDATE notifications SET is_read=1 WHERE task_id=? AND type='job_applied'").run(id);
    notify(a.worker_id, "application_accepted", id, { jobTitle: t.title });
    others.forEach((w) => notify(w, "not_selected", id, { jobTitle: t.title }));
    return { worker: a.worker_id, others };
  });
  notifyUsers([user.id, info.worker, ...info.others]);
  notifyAll();
}

export function markRead(user, b = {}) {
  if (b.all === true) db.prepare("UPDATE notifications SET is_read=1 WHERE user_id=?").run(user.id);
  else for (const nid of (Array.isArray(b.ids) ? b.ids : []).slice(0, 50)) db.prepare("UPDATE notifications SET is_read=1 WHERE user_id=? AND id=?").run(user.id, Number(nid));
}
export function setConsent(user, b = {}) { db.prepare("UPDATE users SET share_phone=? WHERE id=?").run(b.sharePhone === true ? 1 : 0, user.id); }

// The person who posted the job confirms the helper finished it: the job ends for both people (and leaves both lists).
export function completeJob(user, id) {
  const t = tx(() => {
    const t = db.prepare("SELECT * FROM tasks WHERE id=? AND creator_id=?").get(id, user.id);
    if (!t || t.status === "DELETED") throw new HttpError(404, "Job not found.", "not_found");
    if (t.status !== "ASSIGNED") throw new HttpError(409, "This job is not in progress.", "not_assigned");
    db.prepare("UPDATE tasks SET status='WORKER_COMPLETED', updated_at=datetime('now') WHERE id=?").run(id);
    db.prepare("UPDATE tasks SET status='COMPLETED', updated_at=datetime('now') WHERE id=?").run(id);   // also adds 1 to the helper's jobs done
    notify(t.assigned_worker_id, "job_completed", id, { jobTitle: t.title, byName: user.display_name });
    return t;
  });
  notifyUsers([t.assigned_worker_id, user.id]);
  notifyAll();
}

// Either person of a finished job rates the other, 1 to 5 stars (once per job each).
export function rateJob(user, id, b = {}) {
  const score = Number(b.score);
  if (!Number.isInteger(score) || score < 1 || score > 5) throw new HttpError(400, "Choose 1 to 5 stars.", "invalid_score");
  tx(() => {
    const t = db.prepare("SELECT * FROM tasks WHERE id=? AND (creator_id=? OR assigned_worker_id=?)").get(id, user.id, user.id);
    if (!t) throw new HttpError(404, "Job not found.", "not_found");
    if (t.status !== "COMPLETED") throw new HttpError(409, "This job is not completed yet.", "not_assigned");
    if (db.prepare("SELECT 1 FROM ratings WHERE task_id=? AND rater_id=?").get(id, user.id)) throw new HttpError(409, "You already rated this job.", "already_rated");
    const other = t.creator_id === user.id ? t.assigned_worker_id : t.creator_id;
    db.prepare("INSERT INTO ratings(task_id,rater_id,ratee_id,score) VALUES(?,?,?,?)").run(id, user.id, other, score);
  });
  notifyAll();
}
export function setLanguage(user, b = {}) { db.prepare("UPDATE users SET language=? WHERE id=?").run(b.language === "ne" ? "ne" : "en", user.id); }
