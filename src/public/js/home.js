import { applyLang, t, errText, getLang, setLang, onLang } from "./i18n.js";
import { permsDone, askAll, permState, secureOk } from "./device.js";
import { connect, state, onChange } from "./store.js";
import { uploadPhoto, removePhoto } from "./photo.js";
import { toast } from "./ui.js";
import { startMaps } from "./map.js";
const $ = (id) => document.getElementById(id);
applyLang();

fetch("/api/me").then((r) => { if (!r.ok) throw 0; return r.json(); }).then(({ user }) => {
  if (!user.terms_accepted_at) return (location.href = "/");        // must accept the terms first
  if (!permsDone(user.id)) return (location.href = "/");            // first time on this device: ask for permissions
  document.body.hidden = false;
  // Profile picture: the photo, or a default silhouette. Used by the top-right button, the panel and the big view.
  const btn = $("me-avatar"), big = $("pp-photo"), pic = $("photo-big");
  const setBg = (e, url) => { e.style.backgroundImage = url ? `url(${url})` : ""; e.classList.toggle("no-photo", !url); };
  const showPhoto = () => {
    setBg(btn, user.avatar_url); setBg(big, user.avatar_url); setBg(pic, user.avatar_url);
    $("pp-edit").textContent = t(user.avatar_url ? "editPhoto" : "addPhoto");
    $("pp-remove").hidden = !user.avatar_url;
    big.setAttribute("aria-label", t(user.avatar_url ? "viewPhoto" : "addPhoto"));
  };
  showPhoto();
  $("pp-name").textContent = user.display_name;
  $("pp-email").textContent = user.email;
  $("pp-phone").textContent = user.phone || "-";
  $("pp-dob").textContent = user.date_of_birth || "-";
  // Language: pressing English / नेपाली switches the whole interface straight away and remembers it for this account.
  const showLang = () => document.querySelectorAll("[data-set-lang]").forEach((b) => {
    const on = b.dataset.setLang === (getLang() || "en");
    b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
  });
  document.querySelectorAll("[data-set-lang]").forEach((b) => (b.onclick = (e) => {
    e.stopPropagation();
    if (b.dataset.setLang === (getLang() || "en")) return;
    setLang(b.dataset.setLang);                                   // redraws every screen in the new language
    fetch("/api/language", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: b.dataset.setLang }) });
  }));
  // Overall rating (average of every rating received) and number of jobs done: live from the server.
  const showStats = () => {
    const p = state.profile, n = p.ratingCount;
    $("pp-rating").textContent = p.rating == null ? t("nNoRating") : `★ ${p.rating.toFixed(1)} (${n === 1 ? t("ratingsOne") : t("ratingsN").replace("{n}", n)})`;
    $("pp-done").textContent = String(p.completed);
  };
  showLang(); showStats(); onChange(showStats);

  const panel = $("profile-panel");
  const toggle = (open) => {
    panel.classList.toggle("hidden", !open); btn.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("profile-open", open);            // notification cards step aside while the panel is open
  };
  btn.onclick = (e) => { e.stopPropagation(); toggle(panel.classList.contains("hidden")); };
  document.addEventListener("click", (e) => { if (!panel.contains(e.target) && !$("photo-overlay").contains(e.target)) toggle(false); });

  // Click the picture for a large, clear view.
  const po = $("photo-overlay"), pb = $("photo-box");
  const closePhoto = () => { po.classList.remove("show"); po.inert = true; po.setAttribute("aria-hidden", "true"); };
  // Click the picture: view it large. With the default picture, clicking opens the file chooser instead.
  const pick = () => $("pp-file").click();
  big.onclick = (e) => {
    e.stopPropagation();
    if (!user.avatar_url) return pick();
    $("photo-name").textContent = user.display_name;
    po.inert = false; po.setAttribute("aria-hidden", "false"); po.classList.add("show");
  };
  $("pp-edit").onclick = (e) => { e.stopPropagation(); pick(); };
  $("pp-file").onchange = async () => {
    const f = $("pp-file").files[0]; $("pp-file").value = ""; $("pp-error").textContent = "";
    if (!f) return;
    $("pp-edit").disabled = true;
    const r = await uploadPhoto(f);
    $("pp-edit").disabled = false;
    if (!r.ok) return ($("pp-error").textContent = errText(r.code || "server"));
    user.avatar_url = r.avatar_url; showPhoto(); toast(t("photoUpdated"));
  };
  $("pp-remove").onclick = async (e) => {
    e.stopPropagation();
    const r = await removePhoto();
    if (r.ok) { user.avatar_url = null; showPhoto(); toast(t("photoRemoved")); }
  };
  po.addEventListener("click", (e) => { if (!pb.contains(e.target)) closePhoto(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (po.classList.contains("show")) closePhoto(); else toggle(false); } });

  // ---- Permissions (part of settings): status, "Allow all", and the phone-number switch
  const ST = { granted: ["stGranted", "ok"], denied: ["stDenied", "bad"], unavailable: ["stUnavailable", "bad"], prompt: ["stNotAsked", ""] };
  const setSt = (k, v) => { const e = $(`pp-${k}-st`); e.textContent = t(ST[v][0]); e.className = ST[v][1]; };
  const refreshPerms = async () => { for (const k of ["loc", "cam", "mic"]) setSt(k, await permState(k)); };
  $("pp-share").checked = !!user.share_phone;
  $("pp-share").onchange = () => fetch("/api/consent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sharePhone: $("pp-share").checked }) });
  $("pp-perm-note").textContent = secureOk() ? t("permNote") : t("permInsecure");
  $("pp-allow").onclick = async (e) => {
    e.stopPropagation(); $("pp-allow").disabled = true;
    await askAll((k, v) => setSt(k, v));
    $("pp-share").checked = true; $("pp-share").dispatchEvent(new Event("change"));   // "all" includes sharing the phone number
    $("pp-allow").disabled = false; toast(t("permsDone"));
  };
  refreshPerms();
  onLang(() => {                                                  // redraw the panel's own words after a language switch
    showLang(); showStats(); showPhoto(); refreshPerms();
    $("pp-perm-note").textContent = secureOk() ? t("permNote") : t("permInsecure");
  });

  connect();                                                        // load jobs/notifications and stay live
  startMaps();                                                      // live OpenStreetMap with my position in the middle
}).catch(() => (location.href = "/"));

// Mode switch (Looking for help / Apply to help). The chosen mode is kept only in the page.
document.querySelectorAll(".mode-btn").forEach((b) => (b.onclick = () => {
  const mode = b.dataset.mode;
  document.body.dataset.mode = mode;
  document.querySelectorAll(".mode-btn").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
  $("mode-help").hidden = mode !== "help";
  $("mode-apply").hidden = mode !== "apply";
}));

$("logout").onclick = () =>
  fetch("/api/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(() => (location.href = "/"));
