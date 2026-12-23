// Who is on the map right now, and in which mode. Held in memory only (never saved), and only the APPROXIMATE spot is kept.
import { approx } from "./geo.js";
import { notifyAll, notifyUsers } from "./events.js";
import { db } from "./db.js";
const TTL = 75_000;                       // a page that stops reporting disappears from other people's maps
const people = new Map();                 // userId -> { mode, lat, lng, t }   (approximate spot, shown to everyone)
// EXACT live position, kept only so the person who posted a job can follow the helper they accepted. Never listed in `people`.
const live = new Map();                   // userId -> { lat, lng, t }
const postersOf = (workerId) => db.prepare("SELECT creator_id FROM tasks WHERE assigned_worker_id=? AND status='ASSIGNED'").all(workerId).map((r) => r.creator_id);

export function setPresence(user, b) {
  if (b.mode !== "help" && b.mode !== "apply") return clearPresence(user.id);
  const a = approx(b.lat, b.lng, "p" + user.id);
  if (!a) return;
  const prev = people.get(user.id), fresh = prev && Date.now() - prev.t <= TTL;
  const country = typeof b.cc === "string" && /^[a-z]{2}$/i.test(b.cc) ? b.cc.toLowerCase() : null;   // ISO country code, so people can be found by country
  people.set(user.id, { mode: b.mode, lat: a.lat, lng: a.lng, cc: country, t: Date.now() });
  live.set(user.id, { lat: Math.round(b.lat * 1e5) / 1e5, lng: Math.round(b.lng * 1e5) / 1e5, t: Date.now() });
  const posters = postersOf(user.id); if (posters.length) notifyUsers(posters);       // their map follows this helper
  if (!fresh || prev.mode !== b.mode || prev.lat !== a.lat || prev.lng !== a.lng || prev.cc !== country) notifyAll();   // only when what others see changes
}
export function clearPresence(userId) {
  const had = live.delete(userId); if (had) { const p = postersOf(userId); if (p.length) notifyUsers(p); }
  if (people.delete(userId)) notifyAll();
}
export function liveOf(userId) {
  const l = live.get(userId);
  if (!l) return null;
  if (Date.now() - l.t > TTL) { live.delete(userId); return null; }
  return { lat: l.lat, lng: l.lng };
}
export function others(userId) {
  const now = Date.now(), out = [];
  for (const [id, p] of people) {
    if (now - p.t > TTL) { people.delete(id); continue; }
    if (id !== userId) out.push({ userId: id, mode: p.mode, lat: p.lat, lng: p.lng, cc: p.cc });
  }
  return out;
}
