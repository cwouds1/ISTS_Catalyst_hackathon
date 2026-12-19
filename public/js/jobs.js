// "Looking for help": pull-up sheet, task form, Currently Posted Jobs, description pop-up and delete.
import { t } from "./i18n.js";
import { initSheet } from "./sheet.js";
import { jobs, addJob, removeJob, onJobsChange, metaOf, durationText } from "./store.js";
const $ = (id) => document.getElementById(id);

const { setOpen } = initSheet({ sheet: $("dsheet"), head: $("dhead"), body: $("dbody"), mode: $("mode-help") });

/* ---------------- Form ---------------- */
const CATS = ["cleaning", "delivery", "moving", "repairs", "gardening", "tutoring", "other"];
const cat = $("f-cat");
cat.innerHTML = "";
cat.append(new Option(t("chooseCat"), ""));
CATS.forEach((c) => cat.append(new Option(t("cat_" + c), c)));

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
onJobsChange(renderJobs);

/* ---------------- Job description pop-up ---------------- */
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
  const job = current;
  current = null; lastFocus = null;
  cfOverlay.classList.remove("show"); cfOverlay.inert = true; cfOverlay.setAttribute("aria-hidden", "true");
  closeJob(); removeJob(job); toast(t("deleted"));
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
  addJob({
    title: val("f-title"), desc: val("f-desc"), pay: Number(val("f-pay")), payType: $("f-paytype").value, cat: cat.value,
    dest: val("f-dest"), notes: val("f-notes"), req: val("f-req"),
    minutes: Math.round(Number(val("f-dur")) * Number($("f-dur-unit").value)),
    closesAt: Date.now() + Number(val("f-close")) * Number($("f-close-unit").value) * 3600_000,
  });
  reset(); toast(t("published"));
});
$("job-cancel").addEventListener("click", () => { reset(); setOpen(false); });
renderJobs();
