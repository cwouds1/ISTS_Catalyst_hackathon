// Browser permissions on THIS device (location, camera) and the "first time" flag.
// Browsers only allow location and camera on https:// pages (or localhost).
export const secureOk = () => window.isSecureContext;
const key = (uid) => `perm_done_${uid}`;
export const permsDone = (uid) => localStorage.getItem(key(uid)) === "1";
export const markPermsDone = (uid) => localStorage.setItem(key(uid), "1");

export function askLocation() {
  if (!secureOk() || !navigator.geolocation) return Promise.resolve("unavailable");
  return new Promise((res) => navigator.geolocation.getCurrentPosition(() => res("granted"), (e) => res(e.code === 1 ? "denied" : "unavailable"), { timeout: 12000 }));
}
export async function askCamera() {
  if (!secureOk() || !navigator.mediaDevices?.getUserMedia) return "unavailable";
  try { const s = await navigator.mediaDevices.getUserMedia({ video: true }); s.getTracks().forEach((t) => t.stop()); return "granted"; }
  catch (e) { return e.name === "NotAllowedError" ? "denied" : "unavailable"; }
}
// Current position, or null when not allowed / not available (never blocks the action for long).
export function getPosition() {
  if (!secureOk() || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((res) => navigator.geolocation.getCurrentPosition(
    (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res(null), { timeout: 8000, maximumAge: 60000 }));
}
