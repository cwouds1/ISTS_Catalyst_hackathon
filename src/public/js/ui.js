// Small shared UI pieces.
import { t } from "./i18n.js";
import { lookup, coordText } from "./place.js";

let toastTimer;
export function toast(msg) {
  const el = document.getElementById("toast"); el.textContent = msg; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
export const fmt = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
export const stars = (r) => (r == null ? t("nNoRating") : `★ ${Number(r).toFixed(1)}`);
export const mapUrl = (lat, lng) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
export const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

// One person's exact spot: coordinates right away, then the local name of the place, the state and the country once they are looked up.
function locationBlock(box, titleKey, lat, lng) {
  box.append(el("div", "pc-sub", t(titleKey)));
  const row = (labelKey, value) => { const r = el("div", "pc-row"), b = el("b"); b.append(value); r.append(el("span", "", t(labelKey)), b); box.append(r); return b; };
  if (lat == null || lng == null) return void row("lblLocation", t("notShared"));
  const a = el("a", "", coordText(lat, lng)); a.href = mapUrl(lat, lng); a.target = "_blank"; a.rel = "noopener";
  const wait = t("placeLooking");
  row("lblCoords", a);
  const place = row("lblPlace", wait), state = row("lblState", wait), country = row("lblCountry", wait);
  lookup(lat, lng).then((p) => {
    place.textContent = (p && p.place) || t("placeUnknown"); state.textContent = (p && p.state) || "–"; country.textContent = (p && p.country) || t("placeUnknown");
  });
}
// Contact card for the two people of an accepted job: name, age, phone, and BOTH people's exact location.
export function partnerCard(p, headingKey) {
  const box = el("div", "partner-card");
  box.append(el("div", "pc-head", "✓ " + t(headingKey)));
  const row = (labelKey, value) => { const r = el("div", "pc-row"), b = el("b"); b.append(value); r.append(el("span", "", t(labelKey)), b); box.append(r); };
  row("lblName", p.name); row("nAge", p.age ?? "-"); row("lblPhone", p.phone || t("notShared"));
  locationBlock(box, headingKey === "pcHelper" ? "locTheirHelper" : "locTheirPoster", p.lat, p.lng);
  locationBlock(box, "locYours", p.you ? p.you.lat : null, p.you ? p.you.lng : null);
  return box;
}
