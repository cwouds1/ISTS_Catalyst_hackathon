// Who is on the map right now, and in which mode. Held in memory only (never saved), and only the APPROXIMATE spot is kept.
import { approx } from "./geo.js";
import { notifyAll } from "./events.js";
const TTL = 75_000;                       // a page that stops reporting disappears from other people's maps
const people = new Map();                 // userId -> { mode, lat, lng, t }

export function setPresence(user, b) {
  if (b.mode !== "help" && b.mode !== "apply") return clearPresence(user.id);
  const a = approx(b.lat, b.lng, "p" + user.id);
  if (!a) return;
  const prev = people.get(user.id), fresh = prev && Date.now() - prev.t <= TTL;
  people.set(user.id, { mode: b.mode, lat: a.lat, lng: a.lng, t: Date.now() });
  if (!fresh || prev.mode !== b.mode || prev.lat !== a.lat || prev.lng !== a.lng) notifyAll();   // only when what others see changes
}
export function clearPresence(userId) { if (people.delete(userId)) notifyAll(); }
export function others(userId) {
  const now = Date.now(), out = [];
  for (const [id, p] of people) {
    if (now - p.t > TTL) { people.delete(id); continue; }
    if (id !== userId) out.push({ userId: id, mode: p.mode, lat: p.lat, lng: p.lng });
  }
  return out;
}
