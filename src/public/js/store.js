// Shared state, loaded from the server (the database is the source of truth) and kept live over Server-Sent Events.
import { t, getLang } from "./i18n.js";

export const state = { mine: [], open: [], applied: [], notifications: [], toRate: [], profile: { rating: null, ratingCount: 0, completed: 0 }, people: [], live: [] };
const peopleSubs = new Set();      // people on the map change often; they have their own signal so the job lists are not redrawn for them
export const onPeople = (fn) => peopleSubs.add(fn);
const subs = new Set();
export const onChange = (fn) => subs.add(fn);
const emit = () => subs.forEach((fn) => fn());

async function call(method, url, body) {
  try {
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, ...j };
  } catch { return { ok: false, status: 0, code: "network" }; }
}

let busy = false, again = false, lastSig = "", lastPeople = "";
export async function refresh() {
  if (busy) { again = true; return; }
  busy = true;
  try {
    const r = await call("GET", "/api/state");
    if (r.status === 401 || r.code === "terms_required") return void (location.href = "/");
    if (r.ok) {
      const ps = JSON.stringify([r.people || [], r.live || []]);
      if (ps !== lastPeople) { lastPeople = ps; state.people = r.people || []; state.live = r.live || []; peopleSubs.forEach((fn) => fn()); }
      const sig = JSON.stringify([r.mine, r.open, r.applied, r.notifications, r.toRate, r.profile]);
      if (sig === lastSig) return;                       // nothing changed: don't redraw (a redraw in the middle of a click would swallow it)
      lastSig = sig;
      state.mine = r.mine; state.open = r.open; state.applied = r.applied; state.notifications = r.notifications; state.toRate = r.toRate || []; state.profile = r.profile || state.profile; emit();
    }
  } finally { busy = false; if (again) { again = false; refresh(); } }
}
// Live updates. After any (re)connect, fetch the full current state before trusting the screen.
export function connect() {
  const es = new EventSource("/api/events");
  es.onopen = refresh;
  es.onmessage = refresh;
  refresh();
}

const act = async (p) => { const r = await p; await refresh(); return r; };
export const createJob = (job) => act(call("POST", "/api/jobs", job));
export const deleteJob = (id) => act(call("DELETE", `/api/jobs/${id}`));
export const applyTo = (id, pos) => act(call("POST", `/api/jobs/${id}/apply`, pos || {}));
export const cancelApply = (id) => act(call("POST", `/api/jobs/${id}/cancel`, {}));
export const acceptApplicant = (id, applicationId, pos) => act(call("POST", `/api/jobs/${id}/accept`, { applicationId, ...(pos || {}) }));
export const completeJob = (id) => act(call("POST", `/api/jobs/${id}/complete`, {}));
export const rateJob = (id, score) => act(call("POST", `/api/jobs/${id}/rate`, { score }));
export const dismiss = (ids) => act(call("POST", "/api/notifications/read", { ids }));

export const PAY_KEY = { fixed: "ptFixed", hourly: "ptHourly", negotiable: "ptNeg" };
export const metaOf = (j) => `NPR ${j.pay} · ${t(PAY_KEY[j.payType])} · ${t("cat_" + j.cat)}`;
export function durationText(min) {
  const [n, key] = min % 1440 === 0 ? [min / 1440, "uDay"] : min % 60 === 0 ? [min / 60, "uHour"] : [min, "uMin"];
  const unit = n === 1 && getLang() !== "ne" ? t(key).replace(/s$/, "") : t(key);   // "1 hour", not "1 hours"
  return `${n} ${unit}`;
}
export const closeText = (ms) =>
  new Date(ms).toLocaleString(getLang() === "ne" ? "ne-NP" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
