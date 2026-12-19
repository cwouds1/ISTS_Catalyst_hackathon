import { applyLang, t } from "./i18n.js";
import { permsDone } from "./device.js";
import { connect } from "./store.js";
const $ = (id) => document.getElementById(id);
applyLang();

fetch("/api/me").then((r) => { if (!r.ok) throw 0; return r.json(); }).then(({ user }) => {
  if (!user.terms_accepted_at) return (location.href = "/");        // must accept the terms first
  if (!permsDone(user.id)) return (location.href = "/");            // first time on this device: ask for permissions
  document.body.hidden = false;
  const initial = user.display_name.trim().charAt(0).toUpperCase();
  // Profile picture button: photo if there is one, otherwise the first letter of the name.
  const btn = $("me-avatar");
  if (user.avatar_url) btn.style.backgroundImage = `url(${user.avatar_url})`; else btn.textContent = initial;
  const big = $("pp-photo");
  if (user.avatar_url) big.style.backgroundImage = `url(${user.avatar_url})`; else { big.textContent = initial; big.classList.add("no-photo"); }
  $("pp-name").textContent = user.display_name;
  $("pp-email").textContent = user.email;
  $("pp-phone").textContent = user.phone || "-";
  $("pp-dob").textContent = user.date_of_birth || "-";
  $("pp-lang").textContent = user.language === "ne" ? "नेपाली" : "English";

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
  big.onclick = (e) => {
    e.stopPropagation();
    const pic = $("photo-big");
    pic.style.backgroundImage = user.avatar_url ? `url(${user.avatar_url})` : ""; pic.textContent = user.avatar_url ? "" : initial;
    pic.classList.toggle("no-photo", !user.avatar_url);
    $("photo-name").textContent = user.display_name;
    po.inert = false; po.setAttribute("aria-hidden", "false"); po.classList.add("show");
  };
  po.addEventListener("click", (e) => { if (!pb.contains(e.target)) closePhoto(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (po.classList.contains("show")) closePhoto(); else toggle(false); } });

  connect();                                                        // load jobs/notifications and stay live
}).catch(() => (location.href = "/"));

$("logout").onclick = () =>
  fetch("/api/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(() => (location.href = "/"));
