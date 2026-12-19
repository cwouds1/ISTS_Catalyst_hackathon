import { applyLang, t } from "./i18n.js";
const $ = (id) => document.getElementById(id);
applyLang();

fetch("/api/me").then((r) => { if (!r.ok) throw 0; return r.json(); }).then(({ user }) => {
  if (!user.terms_accepted_at) return (location.href = "/");   // must accept the terms first
  document.body.hidden = false;
  // Profile picture button: photo if there is one, otherwise the first letter of the name.
  const btn = $("me-avatar");
  if (user.avatar_url) { btn.style.backgroundImage = `url(${user.avatar_url})`; }
  else btn.textContent = user.display_name.trim().charAt(0).toUpperCase();
  $("pp-photo").style.backgroundImage = user.avatar_url ? `url(${user.avatar_url})` : "";
  $("pp-name").textContent = user.display_name;
  $("pp-email").textContent = user.email;
  $("pp-phone").textContent = user.phone || "-";
  $("pp-dob").textContent = user.date_of_birth || "-";
  $("pp-lang").textContent = user.language === "ne" ? "नेपाली" : "English";

  const panel = $("profile-panel");
  const toggle = (open) => { panel.classList.toggle("hidden", !open); btn.setAttribute("aria-expanded", String(open)); };
  btn.onclick = (e) => { e.stopPropagation(); toggle(panel.classList.contains("hidden")); };
  document.addEventListener("click", (e) => { if (!panel.contains(e.target)) toggle(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggle(false); });
}).catch(() => (location.href = "/"));

// Mode switch. The chosen mode is kept only in the page (nothing is stored).
document.querySelectorAll(".mode-btn").forEach((b) => (b.onclick = () => {
  const mode = b.dataset.mode;
  document.body.dataset.mode = mode;
  document.querySelectorAll(".mode-btn").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
  $("mode-help").hidden = mode !== "help";
  $("mode-apply").hidden = mode !== "apply";
}));

$("logout").onclick = () =>
  fetch("/api/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(() => (location.href = "/"));
