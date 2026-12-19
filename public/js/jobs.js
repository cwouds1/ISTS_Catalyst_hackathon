// "Looking for help": pull-up sheet, task form and the Currently Posted Jobs list.
// Jobs are kept in this page only (nothing but account data is stored in the database).
import { t, getLang } from "./i18n.js";
const $ = (id) => document.getElementById(id);

/* ---------------- Pull-up sheet (drag, swipe, click or keyboard) ---------------- */
const sheet = $("dsheet"), head = $("dhead"), body = $("dbody");
let open = false, drag = null;
const closedY = () => sheet.offsetHeight - head.offsetHeight;
function place(y, animate) {
  sheet.style.transition = animate ? "transform .3s cubic-bezier(.2,.8,.2,1)" : "none";
  sheet.style.transform = `translateY(${y}px)`;
}
function setOpen(v, animate = true) {
  open = v;
  place(v ? 0 : closedY(), animate);
  sheet.classList.toggle("open", v);
  head.setAttribute("aria-expanded", String(v));
  body.inert = !v;                       // hidden fields can't be tabbed into while collapsed
}
head.addEventListener("pointerdown", (e) => {
  drag = { startY: e.clientY, base: open ? 0 : closedY(), moved: 0, lastY: e.clientY, lastT: performance.now(), v: 0 };
  try { head.setPointerCapture(e.pointerId); } catch {}
});
head.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dy = e.clientY - drag.startY;
  drag.moved = Math.max(drag.moved, Math.abs(dy));
  const now = performance.now();
  drag.v = (e.clientY - drag.lastY) / Math.max(1, now - drag.lastT);   // px per ms (negative = up)
  drag.lastY = e.clientY; drag.lastT = now;
  place(Math.min(closedY(), Math.max(0, drag.base + dy)), false);
});
const endDrag = (e) => {
  if (!drag) return;
  const d = drag; drag = null;
  if (d.moved < 6) return setOpen(!open);                              // a tap toggles
  const y = Math.min(closedY(), Math.max(0, d.base + (e.clientY - d.startY)));
  if (Math.abs(d.v) > 0.4) return setOpen(d.v < 0);                    // a quick flick decides
  setOpen(y < closedY() / 2);                                          // otherwise nearest end
};
head.addEventListener("pointerup", endDrag);
head.addEventListener("pointercancel", endDrag);
head.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(!open); }
  if (e.key === "ArrowUp") setOpen(true);
  if (e.key === "ArrowDown") setOpen(false);
});
window.addEventListener("resize", () => setOpen(open, false));
const modeObserver = new MutationObserver(() => setOpen(open, false));   // re-measure when this mode becomes visible
modeObserver.observe($("mode-help"), { attributes: true, attributeFilter: ["hidden"] });
// The page is hidden until login is confirmed, so measure again once it is shown.
new MutationObserver(() => setOpen(open, false)).observe(document.body, { attributes: true, attributeFilter: ["hidden"] });
setOpen(false, false);

/* ---------------- Form ---------------- */
const CATS = ["cleaning", "delivery", "moving", "repairs", "gardening", "tutoring", "other"];
const cat = $("f-cat");
cat.innerHTML = "";
cat.append(new Option(t("chooseCat"), ""));
CATS.forEach((c) => cat.append(new Option(t("cat_" + c), c)));

const PAY_KEY = { fixed: "ptFixed", hourly: "ptHourly", negotiable: "ptNeg" };
const jobs = [];
const val = (id) => $(id).value.trim();
const setErr = (k, key) => ($("e-" + k).textContent = key ? t("v." + key) : "");

function validate() {
  let ok = true;
  const bad = (k, key) => { setErr(k, key); ok = false; };
  ["title", "desc", "cat", "dur", "close", "pay", "dest", "photos"].forEach((k) => setErr(k, ""));
  if (val("f-title").length < 3 || val("f-title").length > 100) bad("title", "title");
  if (val("f-desc").length < 10 || val("f-desc").length > 2000) bad("desc", "desc");
  if (!cat.value) bad("cat", "cat");
  const mins = Number(val("f-dur")) * Number($("f-dur-unit").value);
  if (!(mins >= 5 && mins <= 1440)) bad("dur", "dur");
  const hrs = Number(val("f-close")) * Number($("f-close-unit").value);
  if (!(hrs > 0 && hrs <= 720)) bad("close", "close");
  const pay = val("f-pay");
  if (pay === "" || !Number.isInteger(Number(pay)) || Number(pay) < 0 || Number(pay) > 10_000_000) bad("pay", "pay");
  if (!val("f-dest")) bad("dest", "dest");
  const files = [...$("f-photos").files];
  if (files.length > 5 || files.some((f) => !f.type.startsWith("image/"))) bad("photos", "photos");
  return ok;
}

function reset() {
  $("job-form").reset();
  ["title", "desc", "cat", "dur", "close", "pay", "dest", "photos"].forEach((k) => setErr(k, ""));
}

/* ---------------- Currently Posted Jobs ---------------- */
function renderJobs() {
  const box = $("job-list");
  box.textContent = "";
  if (!jobs.length) {
    const d = document.createElement("div"); d.className = "no-job"; d.textContent = t("noJob");
    return box.append(d);
  }
  const ol = document.createElement("ol"); ol.className = "job-list";
  jobs.forEach((j) => {
    const li = document.createElement("li");
    li.tabIndex = 0; li.setAttribute("role", "button");
    li.textContent = j.title;
    const small = document.createElement("small");
    small.textContent = metaOf(j);
    li.append(small); ol.append(li);
    li.addEventListener("click", () => openJob(j, li));
    li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openJob(j, li); } });
  });
  box.append(ol);
}

/* ---------------- Job description pop-up ---------------- */
const metaOf = (j) => `NPR ${j.pay} · ${t(PAY_KEY[j.payType])} · ${t("cat_" + j.cat)}`;
function durationText(min) {
  const [n, key] = min % 1440 === 0 ? [min / 1440, "uDay"] : min % 60 === 0 ? [min / 60, "uHour"] : [min, "uMin"];
  const unit = n === 1 && getLang() !== "ne" ? t(key).replace(/s$/, "") : t(key);   // "1 hour", not "1 hours"
  return `${n} ${unit}`;
}
const overlay = $("job-overlay"), modal = $("job-modal");
let lastFocus = null, current = null;
function openJob(j, from) {
  lastFocus = from; current = j;
  $("jm-title").textContent = j.title;
  $("jm-meta").textContent = metaOf(j);
  $("jm-desc").textContent = j.desc;
  $("jm-loc").textContent = j.dest;
  $("jm-time").textContent = durationText(j.minutes);
  $("jm-notes").textContent = j.notes || t("noNotes");
  overlay.inert = false; overlay.setAttribute("aria-hidden", "false");
  overlay.classList.add("show");
  modal.scrollTop = 0; modal.focus({ preventScroll: true });
}
function closeJob() {
  if (!overlay.classList.contains("show")) return;
  overlay.classList.remove("show");
  overlay.inert = true; overlay.setAttribute("aria-hidden", "true");
  lastFocus?.focus?.({ preventScroll: true });
}
// Clicking anywhere outside the description box closes it; clicks inside do not.
overlay.addEventListener("click", (e) => { if (!modal.contains(e.target)) closeJob(); });

/* ---------------- Delete a job (with "Are you sure?") ---------------- */
const cfOverlay = $("confirm-overlay"), cfBox = $("confirm-box");
const confirmOpen = () => cfOverlay.classList.contains("show");
function openConfirm() {
  cfOverlay.inert = false; cfOverlay.setAttribute("aria-hidden", "false");
  cfOverlay.classList.add("show"); $("cf-cancel").focus({ preventScroll: true });
}
function closeConfirm() {
  if (!confirmOpen()) return;
  cfOverlay.classList.remove("show"); cfOverlay.inert = true; cfOverlay.setAttribute("aria-hidden", "true");
  $("jm-trash").focus({ preventScroll: true });
}
$("jm-trash").addEventListener("click", openConfirm);
$("cf-cancel").addEventListener("click", closeConfirm);
cfOverlay.addEventListener("click", (e) => { if (!cfBox.contains(e.target)) closeConfirm(); });
$("cf-delete").addEventListener("click", () => {
  const i = jobs.indexOf(current);
  if (i >= 0) jobs.splice(i, 1);
  current = null; lastFocus = null;
  cfOverlay.classList.remove("show"); cfOverlay.inert = true; cfOverlay.setAttribute("aria-hidden", "true");
  closeJob(); renderJobs(); toast(t("deleted"));
});
// Esc closes the confirmation first, then the description box.
document.addEventListener("keydown", (e) => { if (e.key === "Escape") (confirmOpen() ? closeConfirm() : closeJob()); });

let toastTimer;
function toast(msg) {
  const el = $("toast"); el.textContent = msg; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

$("job-form").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!validate()) return;
  jobs.push({ title: val("f-title"), desc: val("f-desc"), pay: Number(val("f-pay")), payType: $("f-paytype").value, cat: cat.value,
    dest: val("f-dest"), notes: val("f-notes"), minutes: Math.round(Number(val("f-dur")) * Number($("f-dur-unit").value)) });
  renderJobs(); reset(); toast(t("published"));
});
$("job-cancel").addEventListener("click", () => { reset(); setOpen(false); });
renderJobs();
