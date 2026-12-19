// Small shared UI pieces.
import { t } from "./i18n.js";

let toastTimer;
export function toast(msg) {
  const el = document.getElementById("toast"); el.textContent = msg; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
export const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
export const stars = (r) => (r == null ? t("nNoRating") : `★ ${Number(r).toFixed(1)}`);
export const mapUrl = (lat, lng) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

// Contact card for the two people of an accepted job: name, age, phone, location.
export function partnerCard(p, headingKey) {
  const box = el("div", "partner-card");
  box.append(el("div", "pc-head", "✓ " + t(headingKey)));
  const row = (labelKey, value) => { const r = el("div", "pc-row"), b = el("b"); b.append(value); r.append(el("span", "", t(labelKey)), b); box.append(r); };
  row("lblName", p.name); row("nAge", p.age ?? "-"); row("lblPhone", p.phone || t("notShared"));
  if (p.lat != null && p.lng != null) {
    const a = el("a", "", `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)} · ${t("openMap")}`);
    a.href = mapUrl(p.lat, p.lng); a.target = "_blank"; a.rel = "noopener"; row("lblLocation", a);
  } else row("lblLocation", t("notShared"));
  return box;
}
