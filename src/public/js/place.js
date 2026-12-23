// Reverse geocoding (coordinates -> the LOCAL name of the place, state and country) with OpenStreetMap's Nominatim.
// accept-language=xx asks for each place's own local-language names (e.g. नेपाल, not Nepal). Results are cached by coordinate
// and requests are spaced out, as the free server asks (max 1 request a second).
const KEY = "place_cache_v2";
let cache = {}; try { cache = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch {}
const pending = new Map();
let chain = Promise.resolve();
const keyOf = (lat, lng) => `${lat.toFixed(4)},${lng.toFixed(4)}`;
const save = () => { try { const k = Object.keys(cache); if (k.length > 200) k.slice(0, 100).forEach((x) => delete cache[x]); localStorage.setItem(KEY, JSON.stringify(cache)); } catch {} };

function parse(j) {
  const a = j.address || {};
  const road = a.road || a.pedestrian || a.footway || a.path || "";
  const spot = j.name || a.amenity || a.building || a.shop || a.tourism || a.house_number || "";
  const area = a.neighbourhood || a.quarter || a.suburb || a.hamlet || a.city_district || "";
  const city = a.city || a.town || a.village || a.municipality || a.county || "";
  const uniq = [...new Set([spot, road, area, city].filter(Boolean))];
  return { cc: (a.country_code || "").toLowerCase() || null, place: uniq.join(", ") || j.display_name || "", state: a.state || a.province || a.region || a.state_district || "", country: a.country || "", full: j.display_name || "" };
}
export function lookup(lat, lng) {
  if (typeof lat !== "number" || typeof lng !== "number") return Promise.resolve(null);
  const k = keyOf(lat, lng);
  if (cache[k]) return Promise.resolve(cache[k]);
  if (pending.has(k)) return pending.get(k);
  const p = new Promise((resolve) => {
    chain = chain.then(async () => {
      if (cache[k]) return resolve(cache[k]);
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=xx&lat=${lat}&lon=${lng}`);
        if (!r.ok) throw new Error("geocode");
        const out = parse(await r.json()); cache[k] = out; save(); resolve(out);
      } catch { resolve(null); }
      await new Promise((s) => setTimeout(s, 1100));
    });
  }).finally(() => pending.delete(k));
  pending.set(k, p);
  return p;
}
export const coordText = (lat, lng) => `${Math.abs(lat).toFixed(5)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(lng).toFixed(5)}° ${lng >= 0 ? "E" : "W"}`;

// All countries, named in the person's language, for the country picker (Nepal first).
export function countryList(lang) {
  const dn = new Intl.DisplayNames([lang === "ne" ? "ne" : "en"], { type: "region" }), out = [];
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const c = String.fromCharCode(a, b); let n; try { n = dn.of(c); } catch { continue; }
    if (n && n !== c) out.push({ cc: c.toLowerCase(), name: n });
  }
  out.sort((x, y) => (x.cc === "np" ? -1 : y.cc === "np" ? 1 : x.name.localeCompare(y.name)));
  return out;
}
