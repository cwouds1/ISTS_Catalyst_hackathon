// "Apply to help": keyword search over the posted jobs, results list, and details under the search bar.
import { t, getLang } from "./i18n.js";
import { initSheet } from "./sheet.js";
import { jobs, applied, isApplied, applyTo, cancelApply, onJobsChange, metaOf, durationText, closeText } from "./store.js";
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
  const fields = [                                  // [weight, words]
    [3, words(job.title)], [2, words(t("cat_" + job.cat) + " " + job.cat)],
    [1, words(job.desc)], [1, words(job.dest)], [1, words(job.notes)], [1, words(job.req)],
  ];
  let total = 0;
  for (const q of tokens) {
    let best = 0;
    for (const [weight, ws] of fields) if (weight > best && ws.some((w) => matches(q, w))) best = weight;
    total += best;
  }
  return total;
}

/* ---------------- Rendering ---------------- */
let toastTimer;
function toast(msg) {
  const el = $("toast"); el.textContent = msg; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}
const input = $("search-input"), clearBtn = $("search-clear");
let selected = null;

function results() {
  const tokens = [...new Set(words(input.value))];
  if (!tokens.length) return jobs.slice();         // no search: every posted job, in order
  return jobs.map((j, i) => ({ j, i, s: score(j, tokens) })).filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.j);
}

function renderList() {
  const list = $("apply-list"), found = results(), searching = words(input.value).length > 0;
  list.textContent = "";
  $("apply-count").textContent = jobs.length ? `· ${found.length} ${t("found")}` : "";
  if (!found.length) {
    const d = document.createElement("div"); d.className = "no-result";
    d.textContent = jobs.length ? t("noMatch") : t("noJobsYet");
    if (jobs.length && searching) { const h = document.createElement("div"); h.textContent = t("noMatchHint"); d.append(h); }
    return list.append(d);
  }
  const ol = document.createElement("ol"); ol.className = "job-list";
  found.forEach((j) => {
    const li = document.createElement("li");
    li.tabIndex = 0; li.setAttribute("role", "button");
    if (j === selected) li.classList.add("selected");
    li.textContent = j.title;
    const small = document.createElement("small"); small.textContent = metaOf(j);
    if (isApplied(j)) { const tag = document.createElement("span"); tag.className = "tag-applied"; tag.textContent = t("appliedTag"); small.append(tag); }
    li.append(small); ol.append(li);
    li.addEventListener("click", () => select(j));
    li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(j); } });
  });
  list.append(ol);
}

// Right side: only the jobs this user pressed "Apply" on, numbered in the order they were applied.
function renderApplied() {
  const box = $("applied-list");
  box.textContent = "";
  if (!applied.length) { const d = document.createElement("div"); d.className = "no-job"; d.textContent = t("noApplied"); return box.append(d); }
  const ol = document.createElement("ol"); ol.className = "job-list";
  applied.forEach((j) => {
    const li = document.createElement("li");
    li.tabIndex = 0; li.setAttribute("role", "button");
    if (j === selected) li.classList.add("selected");
    li.textContent = j.title;
    const small = document.createElement("small"); small.textContent = metaOf(j);
    li.append(small); ol.append(li);
    li.addEventListener("click", () => select(j));
    li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(j); } });
  });
  box.append(ol);
}

function row(dl, label, value) {
  const dt = document.createElement("dt"), dd = document.createElement("dd");
  dt.textContent = label; dd.textContent = value || t("notProvided");
  dl.append(dt, dd);
}
function renderDetail() {
  const box = $("apply-detail");
  box.textContent = "";
  if (!selected) {
    if (jobs.length) { const p = document.createElement("p"); p.className = "select-hint"; p.textContent = t("selectHint"); box.append(p); }
    return;
  }
  const j = selected, card = document.createElement("div"); card.className = "detail-card";
  const x = document.createElement("button"); x.type = "button"; x.className = "detail-close"; x.textContent = "×";
  x.setAttribute("aria-label", t("closeDetail")); x.title = t("closeDetail"); x.onclick = () => select(null);
  const h = document.createElement("h3"); h.textContent = j.title;
  const m = document.createElement("p"); m.className = "jm-meta"; m.textContent = metaOf(j);
  const dl = document.createElement("dl");
  row(dl, t("lblDesc"), j.desc);
  row(dl, t("lblCategory"), t("cat_" + j.cat));
  row(dl, t("lblPay"), `NPR ${j.pay} · ${t({ fixed: "ptFixed", hourly: "ptHourly", negotiable: "ptNeg" }[j.payType])}`);
  row(dl, t("lblLocation"), j.dest);
  row(dl, t("lblTime"), durationText(j.minutes));
  row(dl, t("lblCloses"), closeText(j.closesAt));
  row(dl, t("lblReq"), j.req);
  row(dl, t("fNotes"), j.notes);
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "apply-btn";
  btn.textContent = isApplied(j) ? t("appliedBtn") : t("applyBtn"); btn.disabled = isApplied(j);
  btn.onclick = () => { applyTo(j); toast(t("appliedToast")); };
  card.append(x, h, m, dl, btn);
  if (isApplied(j)) {            // already applied: offer to cancel the help
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "cancel-help";
    cancel.textContent = t("cancelHelp");
    cancel.onclick = () => { cancelApply(j); toast(t("cancelledToast")); };
    card.append(cancel);
  }
  box.append(card);
}
function select(j) { selected = j; renderList(); renderApplied(); renderDetail(); }

function refresh() {
  if (selected && !jobs.includes(selected)) selected = null;     // the job was deleted in "Looking for help"
  clearBtn.hidden = input.value === "";
  renderList(); renderApplied(); renderDetail();
}
input.addEventListener("input", refresh);
// Clear: remove the search text and show every posted job again, in order.
clearBtn.addEventListener("click", () => { input.value = ""; refresh(); input.focus(); });
input.addEventListener("keydown", (e) => { if (e.key === "Escape" && input.value) { input.value = ""; refresh(); } });
onJobsChange(refresh);
refresh();
