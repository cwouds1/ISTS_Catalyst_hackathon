// "Apply to help": keyword search over open jobs, details under the search bar, Apply / Cancel help,
// and "Applied Jobs" on the right (with the poster's details once accepted).
import { t, errText } from "./i18n.js";
import { initSheet } from "./sheet.js";
import { state, onChange, applyTo, cancelApply, metaOf, durationText, closeText, PAY_KEY } from "./store.js";
import { getPosition } from "./device.js";
import { toast, el, partnerCard } from "./ui.js";
import { askComplete } from "./rate.js";
const $ = (id) => document.getElementById(id);

initSheet({ sheet: $("asheet"), head: $("ahead"), body: $("abody"), mode: $("mode-apply") });

/* ---------------- Keyword matching (tolerates small typos) ---------------- */
const norm = (s) => String(s || "").toLowerCase().normalize("NFC");
const words = (s) => norm(s).split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
const withinOne = (a, b) => {                       // edit distance <= 1
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
};
const matches = (q, w) => w === q || (q.length >= 3 && w.includes(q)) || (q.length >= 4 && withinOne(q, w));
function score(job, tokens) {
  const fields = [[3, words(job.title)], [2, words(t("cat_" + job.cat) + " " + job.cat)],
    [1, words(job.desc)], [1, words(job.dest)], [1, words(job.notes)], [1, words(job.req)]];
  let total = 0;
  for (const q of tokens) {
    let best = 0;
    for (const [weight, ws] of fields) if (weight > best && ws.some((w) => matches(q, w))) best = weight;
    total += best;
  }
  return total;
}

/* ---------------- Rendering ---------------- */
const input = $("search-input"), clearBtn = $("search-clear");
let selectedId = null;
const find = (id) => state.open.find((j) => j.id === id) || state.applied.find((j) => j.id === id);

function results() {
  const tokens = [...new Set(words(input.value))];
  if (!tokens.length) return state.open.slice();   // no search: every open job, in order
  return state.open.map((j, i) => ({ j, i, s: score(j, tokens) })).filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.j);
}
const STATUS = { APPLIED: ["tag-wait", "stWaiting"], ACCEPTED: ["tag-applied", "stAccepted"], NOT_SELECTED: ["tag-grey", "stNotSelected"] };
function statusTag(s) { const [cls, key] = STATUS[s]; return el("span", "tag " + cls, t(key)); }

function item(j, withPartner) {
  const li = el("li"); li.tabIndex = 0; li.setAttribute("role", "button");
  if (j.id === selectedId) li.classList.add("selected");
  li.append(document.createTextNode(j.title));
  const small = el("small", "", metaOf(j));
  if (j.myStatus) small.append(statusTag(j.myStatus));
  if (withPartner && j.myStatus === "ACCEPTED") {            // "Completed" to the right of the status tag: only the helper can press it
    const done = el("button", "complete-btn", t("btnCompleted")); done.type = "button";
    done.onclick = (e) => { e.stopPropagation(); askComplete(j, done); };
    const grp = el("span", "tag-group"); grp.append(small.lastElementChild, done); small.append(grp);
  }
  li.append(small);
  if (withPartner && j.partner) li.append(partnerCard(j.partner, "pcPoster"));   // poster's details, in Applied Jobs
  li.addEventListener("click", (e) => { if (!e.target.closest("a, button")) select(j.id); });
  li.addEventListener("keydown", (e) => { if (e.target.closest("button")) return; if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(j.id); } });
  return li;
}
function renderList() {
  const list = $("apply-list"), found = results(), searching = words(input.value).length > 0;
  list.textContent = "";
  $("apply-count").textContent = state.open.length ? `· ${found.length} ${t("found")}` : "";
  if (!found.length) {
    const d = el("div", "no-result", state.open.length ? t("noMatch") : t("noJobsYet"));
    if (state.open.length && searching) d.append(el("div", "", t("noMatchHint")));
    return list.append(d);
  }
  const ol = el("ol", "job-list"); found.forEach((j) => ol.append(item(j, false))); list.append(ol);
}
function renderApplied() {
  const box = $("applied-list");
  box.textContent = "";
  if (!state.applied.length) return box.append(el("div", "no-job", t("noApplied")));
  const ol = el("ol", "job-list"); state.applied.forEach((j) => ol.append(item(j, true))); box.append(ol);
}
function row(dl, label, value) { dl.append(el("dt", "", label), el("dd", "", value || t("notProvided"))); }
function renderDetail() {
  const box = $("apply-detail");
  box.textContent = "";
  const j = find(selectedId);
  if (!j) { selectedId = null; if (state.open.length) box.append(el("p", "select-hint", t("selectHint"))); return; }
  const card = el("div", "detail-card");
  const x = el("button", "detail-close", "×"); x.type = "button"; x.title = t("closeDetail"); x.setAttribute("aria-label", t("closeDetail")); x.onclick = () => select(null);
  const dl = el("dl");
  row(dl, t("lblPostedBy"), j.creatorName);
  row(dl, t("lblDesc"), j.desc); row(dl, t("lblCategory"), t("cat_" + j.cat));
  row(dl, t("lblPay"), `NPR ${j.pay} · ${t(PAY_KEY[j.payType])}`);
  row(dl, t("lblLocation"), j.dest); row(dl, t("lblTime"), durationText(j.minutes));
  row(dl, t("lblCloses"), closeText(j.closesAt)); row(dl, t("lblReq"), j.req); row(dl, t("fNotes"), j.notes);
  card.append(x, el("h3", "", j.title), el("p", "jm-meta", metaOf(j)), dl);

  if (j.myStatus === "ACCEPTED") {
    card.append(el("div", "status-banner ok", t("stAcceptedLong")));
    if (j.partner) card.append(partnerCard(j.partner, "pcPoster"));
    const done = el("button", "apply-btn", t("btnCompleted")); done.type = "button";
    done.onclick = () => askComplete(j, done);
    card.append(done);
  } else if (j.myStatus === "NOT_SELECTED") {
    card.append(el("div", "status-banner grey", t("stNotSelectedLong")));
  } else if (j.myStatus === "APPLIED") {
    const done = el("button", "apply-btn", t("appliedBtn")); done.disabled = true;
    const cancel = el("button", "cancel-help", t("cancelHelp")); cancel.type = "button";
    cancel.onclick = async () => { cancel.disabled = true; const r = await cancelApply(j.id); toast(r.ok ? t("cancelledToast") : errText(r.code || "server")); };
    card.append(done, cancel);
  } else {
    card.append(el("p", "apply-note", t("applyNote")));
    const btn = el("button", "apply-btn", t("applyBtn")); btn.type = "button";
    btn.onclick = async () => {
      btn.disabled = true;
      const r = await applyTo(j.id, await getPosition());      // your location is attached if you allowed it
      if (r.ok) toast(t("appliedToast")); else { toast(errText(r.code || "server")); btn.disabled = false; }
    };
    card.append(btn);
  }
  box.append(card);
}
function select(id) { selectedId = id; renderAll(); }
function renderAll() {
  clearBtn.hidden = input.value === "";
  renderList(); renderApplied(); renderDetail();
}
input.addEventListener("input", renderAll);
// Clear: remove the search text and show every open job again, in order.
clearBtn.addEventListener("click", () => { input.value = ""; renderAll(); input.focus(); });
input.addEventListener("keydown", (e) => { if (e.key === "Escape" && input.value) { input.value = ""; renderAll(); } });
onChange(renderAll);
renderAll();
