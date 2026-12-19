// Helper finishes a job: "Is the work completed?" confirmation, then the star rating for the person who posted it.
import { t, errText, onLang } from "./i18n.js";
import { state, onChange, completeJob, rateJob } from "./store.js";
import { toast, fmt } from "./ui.js";
const $ = (id) => document.getElementById(id);
function setOverlay(o, on) { o.inert = !on; o.setAttribute("aria-hidden", String(!on)); o.classList.toggle("show", on); }

/* ---------------- "Is the work completed?" ---------------- */
const cmO = $("cm-overlay"), cmBox = $("cm-box");
let cmJob = null, cmFrom = null;
const cmOpen = () => cmO.classList.contains("show");
export function askComplete(job, from) {
  cmJob = job; cmFrom = from || null;
  $("cm-text").textContent = fmt(t("cmText"), { title: job.title });
  setOverlay(cmO, true); $("cm-no").focus({ preventScroll: true });
}
function closeComplete(refocus = true) {
  if (!cmOpen()) return;
  setOverlay(cmO, false); if (refocus) cmFrom?.focus?.({ preventScroll: true });
}
$("cm-no").addEventListener("click", () => closeComplete());
cmO.addEventListener("click", (e) => { if (!cmBox.contains(e.target)) closeComplete(); });
$("cm-yes").addEventListener("click", async () => {
  const id = cmJob?.id; if (id == null) return;
  closeComplete(false);
  const r = await completeJob(id);            // the job leaves both lists; the rating pop-up follows from the refreshed state
  toast(r.ok ? t("completedToast") : errText(r.code || "server"));
});

/* ---------------- Star rating ---------------- */
const rO = $("rate-overlay"), rBox = $("rate-box"), starsBox = $("rt-stars");
let current = null, score = 0;
const later = new Set();                       // "Not now" hides it until the next page load
for (let n = 1; n <= 5; n++) {
  const b = document.createElement("button"); b.type = "button"; b.className = "star"; b.textContent = "★";
  b.setAttribute("role", "radio"); b.setAttribute("aria-checked", "false"); b.dataset.n = n; b.setAttribute("aria-label", `${n} / 5`);
  b.addEventListener("click", () => setScore(n));
  b.addEventListener("mouseenter", () => paint(n));
  b.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); setScore(Math.min(5, (score || 0) + 1), true); }
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); setScore(Math.max(1, (score || 2) - 1), true); }
  });
  starsBox.append(b);
}
starsBox.addEventListener("mouseleave", () => paint(score));
function paint(n) {
  [...starsBox.children].forEach((b, i) => b.classList.toggle("on", i < n));
  $("rt-label").textContent = n ? t("rate" + n) : "\u00a0";
}
function setScore(n, focus) {
  score = n; paint(n);
  [...starsBox.children].forEach((b, i) => { b.setAttribute("aria-checked", String(i + 1 === n)); b.tabIndex = i + 1 === n ? 0 : -1; if (focus && i + 1 === n) b.focus(); });
  $("rt-submit").disabled = n === 0;
}
function openRating(j) {
  current = j; score = 0;
  const av = $("rt-avatar");                    // the other person's profile picture (or the default one)
  av.style.backgroundImage = j.otherAvatar ? `url(${j.otherAvatar})` : ""; av.classList.toggle("no-photo", !j.otherAvatar);
  $("rt-for").textContent = fmt(t("rateFor"), { name: j.otherName, title: j.title });
  [...starsBox.children].forEach((b) => { b.tabIndex = 0; b.setAttribute("aria-checked", "false"); });
  paint(0); $("rt-submit").disabled = true;
  setOverlay(rO, true); rBox.focus({ preventScroll: true });
}
function closeRating() { current = null; setOverlay(rO, false); }
$("rt-submit").addEventListener("click", async () => {
  if (!current || !score) return;
  const btn = $("rt-submit"); btn.disabled = true;
  const r = await rateJob(current.jobId, score);
  if (r.ok) { closeRating(); toast(t("rateThanks")); }
  else { toast(errText(r.code || "server")); if (r.code === "already_rated" || r.code === "not_found") closeRating(); else btn.disabled = false; }
});
$("rt-later").addEventListener("click", () => { if (current) later.add(current.jobId); closeRating(); show(); });
rO.addEventListener("click", (e) => { if (!rBox.contains(e.target)) { if (current) later.add(current.jobId); closeRating(); show(); } });
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (cmOpen()) closeComplete(); else if (rO.classList.contains("show")) { if (current) later.add(current.jobId); closeRating(); show(); }
});
// Show the rating for the first finished job that is still unrated (also after a reload, until it is rated).
function show() {
  const next = state.toRate.find((j) => !later.has(j.jobId));
  if (!next) { if (current) closeRating(); return; }
  if (!current || current.jobId !== next.jobId) openRating(next);
}
onChange(show);
onLang(() => {                                   // language switched: re-word whatever is open
  if (current) { $("rt-for").textContent = fmt(t("rateFor"), { name: current.otherName, title: current.title }); paint(score); }
  if (cmOpen() && cmJob) $("cm-text").textContent = fmt(t("cmText"), { title: cmJob.title });
});
