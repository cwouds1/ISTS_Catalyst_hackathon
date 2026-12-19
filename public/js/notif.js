// Notification cards, shown just below the profile picture.
import { t, errText, onLang } from "./i18n.js";
import { state, onChange, acceptApplicant, dismiss } from "./store.js";
import { getPosition } from "./device.js";
import { toast, el, fmt, stars } from "./ui.js";

const area = document.getElementById("notif-area"), avatar = document.getElementById("me-avatar");

function head(titleKey, n) {
  const h = el("div", "nc-head"), x = el("button", "nc-x", "×");
  x.type = "button"; x.title = t("nDismiss"); x.setAttribute("aria-label", t("nDismiss"));
  x.onclick = () => dismiss([n.id]);
  h.append(el("b", "", t(titleKey)), x);
  return h;
}
function card(n) {
  const c = el("div", "notif-card nc-" + n.type);
  if (n.type === "job_applied") {
    const a = n.applicant;
    c.append(head("nNewApplicant", n));
    c.append(el("p", "nc-text", fmt(t("nAppliedText"), { name: a.name, title: n.jobTitle })));
    const stats = el("div", "nc-stats");
    [["nAge", a.age ?? "-"], ["nRating", stars(a.rating)], ["nJobs", a.completed]].forEach(([k, v]) => {
      const s = el("div", "nc-stat"); s.append(el("span", "", t(k)), el("b", "", String(v))); stats.append(s);
    });
    c.append(stats);
    const btn = el("button", "mini-btn wide", t("nAccept")); btn.type = "button";
    btn.onclick = async () => {
      btn.disabled = true;
      const r = await acceptApplicant(n.jobId, n.applicationId, await getPosition());
      if (r.ok) toast(t("acceptedToast")); else { toast(errText(r.code || "server")); btn.disabled = false; }
    };
    c.append(btn);
  } else if (n.type === "application_accepted") {
    c.append(head("nAccepted", n), el("p", "nc-text", fmt(t("nAcceptedText"), { title: n.jobTitle })));
  } else if (n.type === "job_completed") {
    c.append(head("nJobDone", n), el("p", "nc-text", fmt(t("nJobDoneText"), { name: n.byName, title: n.jobTitle })));
  } else {
    c.append(head("nNotSelected", n), el("p", "nc-text", fmt(t("nNotSelectedText"), { title: n.jobTitle })));
  }
  return c;
}
// Keep the cards just under the top bar (so the mode tabs and the profile picture stay clickable, also on phones).
const header = document.querySelector(".header");
const place = () => (area.style.top = Math.round(header.getBoundingClientRect().bottom + 6) + "px");
addEventListener("resize", place);
function render() {
  place();
  area.textContent = "";
  state.notifications.forEach((n) => area.append(card(n)));
  avatar.classList.toggle("has-notif", state.notifications.length > 0);
}
onChange(render);
onLang(render);
