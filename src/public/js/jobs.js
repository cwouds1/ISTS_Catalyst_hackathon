// "Looking for help": pull-up sheet, task form, Currently Posted Jobs, description pop-up, applicants and delete.
import { t, errText, onLang } from "./i18n.js";
import { initSheet } from "./sheet.js";
import { state, onChange, createJob, deleteJob, acceptApplicant, metaOf, durationText, refresh } from "./store.js";
import { getPosition } from "./device.js";
import { lastPosition, myCountry } from "./map.js";
import { lookup } from "./place.js";
import { toast, el, stars, partnerCard } from "./ui.js";
import { askComplete } from "./rate.js";
import { photoStrip, uploadJobPhotos } from "./gallery.js";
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

$("job-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!validate()) return;
  const photoFiles = [...$("f-photos").files];
  const here = lastPosition() ? { lat: lastPosition().lat, lng: lastPosition().lng } : await getPosition();   // the server only ever shows others an approximate spot
  const cc = myCountry() || (here ? (await Promise.race([lookup(here.lat, here.lng), new Promise((r) => setTimeout(r, 2500))]))?.cc : null);   // the country the job is in, so it can be found by country
  const r = await createJob({
    title: val("f-title"), desc: val("f-desc"), cat: cat.value, payType: $("f-paytype").value, pay: Number(val("f-pay")),
    dest: val("f-dest"), notes: val("f-notes"), req: val("f-req"),
    minutes: Math.round(Number(val("f-dur")) * Number($("f-dur-unit").value)),
    closeHours: Number(val("f-close")) * Number($("f-close-unit").value),
    ...(here || {}), cc: cc || undefined,
  });
  if (r.ok) {
    reset(); toast(t("published"));
    if (photoFiles.length && r.id) { await uploadJobPhotos(r.id, photoFiles); refresh(); }   // photos follow the job, then everyone's screen updates
  } else toast(errText(r.code || "server"));
});
$("job-cancel").addEventListener("click", () => { reset(); setOpen(false); });
// "Clear": empties every box of the form (title, description, amount, photos, notes ...) at once and keeps the form open
$("job-clear").addEventListener("click", () => { reset(); toast(t("formCleared")); $("f-title").focus(); });

/* ---------------- Currently Posted Jobs ---------------- */
const tag = (cls, text) => el("span", "tag " + cls, text);
// "Completed" sits to the right of "Assigned": the person who posted the job presses it once the helper has finished the work.
function completedBtn(j) {
  const b = el("button", "complete-btn", t("btnCompleted")); b.type = "button";
  b.onclick = (e) => { e.stopPropagation(); askComplete(j, b); };
  return b;
}
function renderJobs() {
  const box = $("job-list");
  box.textContent = "";
  if (!state.mine.length) return box.append(el("div", "no-job", t("noJob")));
  const ol = el("ol", "job-list");
  state.mine.forEach((j) => {
    const li = el("li"); li.tabIndex = 0; li.setAttribute("role", "button");
    li.append(document.createTextNode(j.title));
    const small = el("small", "", metaOf(j));
    if (j.status === "ASSIGNED") { const grp = el("span", "tag-group"); grp.append(tag("tag-applied", t("tagAssigned")), completedBtn(j)); small.append(grp); }
    else if (j.applicants.length) small.append(tag("tag-wait", `${j.applicants.length} ${t("applicantsCount")}`));
    li.append(small);
    if (j.partner) li.append(partnerCard(j.partner, "pcHelper"));      // both persons' details, right in the list
    ol.append(li);
    li.addEventListener("click", (e) => { if (!e.target.closest("a, button")) openJob(j.id, li); });
    li.addEventListener("keydown", (e) => { if (e.target.closest("button")) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openJob(j.id, li); } });
  });
  box.append(ol);
}

/* ---------------- Job description pop-up ---------------- */
const overlay = $("job-overlay"), modal = $("job-modal");
let lastFocus = null, currentId = null;
const currentJob = () => state.mine.find((j) => j.id === currentId);

function renderApplicants(j) {
  const box = $("jm-applicants");
  box.textContent = "";
  box.append(el("div", "sec-title", t("applicantsTitle")));
  if (j.partner) return box.append(partnerCard(j.partner, "pcHelper"));
  if (!j.applicants.length) return box.append(el("div", "no-job", t("noApplicants")));
  j.applicants.forEach((a) => {
    const row = el("div", "applicant");
    const info = el("div", "ap-info");
    info.append(el("b", "", a.name), el("span", "", `${t("nAge")} ${a.age ?? "-"} · ${stars(a.rating)} · ${a.completed} ${t("nJobs")}`));
    const btn = el("button", "mini-btn", t("nAccept")); btn.type = "button";
    btn.onclick = async () => {
      btn.disabled = true;
      const r = await acceptApplicant(j.id, a.appId, await getPosition());
      if (r.ok) toast(t("acceptedToast")); else { toast(errText(r.code || "server")); btn.disabled = false; }
    };
    row.append(info, btn); box.append(row);
  });
}
function fillModal(j) {
  $("jm-title").textContent = j.title;
  $("jm-meta").textContent = metaOf(j);
  $("jm-desc").textContent = j.desc;
  const ph = $("jm-photos"); ph.textContent = ""; const strip = photoStrip(j.photos); if (strip) ph.append(strip);
  $("jm-loc").textContent = j.dest;
  $("jm-time").textContent = durationText(j.minutes);
  $("jm-notes").textContent = j.notes || t("noNotes");
  $("jm-trash").hidden = j.status !== "OPEN";          // assigned jobs can't simply be deleted
  const st = $("jm-status");                                // Assigned + Completed, shown in the description
  st.textContent = "";
  if (j.status === "ASSIGNED") {
    st.append(tag("tag-applied", t("tagAssigned")));
    st.append(completedBtn(j));
  }
  renderApplicants(j);
}
function openJob(id, from) {
  const j = state.mine.find((x) => x.id === id); if (!j) return;
  lastFocus = from; currentId = id; fillModal(j);
  overlay.inert = false; overlay.setAttribute("aria-hidden", "false");
  overlay.classList.add("show");
  modal.scrollTop = 0; modal.focus({ preventScroll: true });
}
function closeJob() {
  if (!overlay.classList.contains("show")) return;
  overlay.classList.remove("show");
  overlay.inert = true; overlay.setAttribute("aria-hidden", "true");
  currentId = null; lastFocus?.focus?.({ preventScroll: true });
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
function closeConfirm(refocus = true) {
  if (!confirmOpen()) return;
  cfOverlay.classList.remove("show"); cfOverlay.inert = true; cfOverlay.setAttribute("aria-hidden", "true");
  if (refocus) $("jm-trash").focus({ preventScroll: true });
}
$("jm-trash").addEventListener("click", openConfirm);
$("cf-cancel").addEventListener("click", () => closeConfirm());
cfOverlay.addEventListener("click", (e) => { if (!cfBox.contains(e.target)) closeConfirm(); });
$("cf-delete").addEventListener("click", async () => {
  const id = currentId; closeConfirm(false); closeJob();
  const r = await deleteJob(id);
  toast(r.ok ? t("deleted") : errText(r.code || "server"));
});
// Esc closes the confirmation first, then the description box.
document.addEventListener("keydown", (e) => { if (e.key === "Escape") (confirmOpen() ? closeConfirm() : closeJob()); });

onChange(() => {
  renderJobs();
  const j = currentJob();                                 // keep an open description box live (new applicants, accepted…)
  if (currentId !== null) { if (j) fillModal(j); else closeJob(); }
});
renderJobs();

// Language switched in the account panel: rebuild the category list, redraw the jobs and any open description.
onLang(() => {
  const keep = cat.value;
  cat.innerHTML = ""; cat.append(new Option(t("chooseCat"), "")); CATS.forEach((c) => cat.append(new Option(t("cat_" + c), c))); cat.value = keep;
  ["title", "desc", "cat", "dur", "close", "pay", "dest", "photos"].forEach((k) => setErr(k, ""));
  renderJobs();
  const j = currentJob(); if (currentId !== null && j) fillModal(j);
});
