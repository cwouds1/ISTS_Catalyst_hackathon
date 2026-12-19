// Live street map (Leaflet + OpenStreetMap) for both modes. The signed-in person is the dot in the middle:
// blue in "Looking for Help", red in "Apply to Help". A radius slider (300 m – 3 km) at the bottom right
// draws a circle around them and zooms the map so exactly that area is visible.
import { t, onLang } from "./i18n.js";
import { secureOk } from "./device.js";

const L = window.L;                                   // Leaflet, loaded from /vendor/leaflet/leaflet.js
const $ = (id) => document.getElementById(id);
const DEFAULT_CENTER = [27.7172, 85.324];             // Kathmandu, shown only until the first GPS fix
const MIN_R = 300, MAX_R = 3000, STEP = 100, START_R = 1000;
const fmt = (m) => (m < 1000 ? `${m} ${t("mapM")}` : `${+(m / 1000).toFixed(1)} ${t("mapKm")}`);

const views = [];        // one per mode
let pos = null;          // latest { lat, lng }
let watchId = null, state = "idle";   // idle | wait | ok | denied | unavailable

function makeView({ modeId, color, id }) {
  const mode = $(modeId), area = mode.querySelector(".map-area");
  area.textContent = "";                                // the old "map comes next" placeholder is replaced by the real map
  area.classList.add("has-map");
  const box = document.createElement("div"); box.className = "map"; box.id = id; area.append(box);

  const map = L.map(box, { zoomControl: true, attributionControl: false, zoomSnap: 0.25, zoomDelta: 1, worldCopyJump: true }).setView(DEFAULT_CENTER, 13);
  L.control.attribution({ position: "bottomleft", prefix: false }).addTo(map);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(map);

  const dot = L.marker(DEFAULT_CENTER, {
    icon: L.divIcon({ className: "me-pin", html: `<span style="--pin:${color}"></span>`, iconSize: [22, 22], iconAnchor: [11, 11] }),
    keyboard: false, zIndexOffset: 1000, interactive: false,
  });
  const ring = L.circle(DEFAULT_CENTER, { radius: START_R, color, weight: 2, opacity: .9, fillColor: color, fillOpacity: .12, interactive: false });

  // radius control, bottom right
  const ctl = document.createElement("div"); ctl.className = "radius-ctl";
  ctl.innerHTML = `<label for="${id}-r"><span class="r-name"></span> <b class="r-val"></b></label>
    <input type="range" id="${id}-r" min="${MIN_R}" max="${MAX_R}" step="${STEP}" value="${START_R}">`;
  area.append(ctl);
  const range = ctl.querySelector("input"), val = ctl.querySelector(".r-val"), name = ctl.querySelector(".r-name");
  L.DomEvent.disableClickPropagation(ctl); L.DomEvent.disableScrollPropagation(ctl);

  // status chip (finding location / blocked)
  const note = document.createElement("div"); note.className = "map-note"; note.hidden = true; area.append(note);

  const v = { mode, area, box, map, dot, ring, range, val, name, note, color, r: START_R, follow: true };
  range.addEventListener("input", () => { v.r = Number(range.value); v.follow = true; draw(v, false); });
  map.on("dragstart", () => { v.follow = false; });     // the person is looking around: stop re-centring on them
  // the map is created while its tab may be hidden; whenever the box changes size (tab shown, phone rotated, sheet resized) fix and refit
  new ResizeObserver(() => { if (box.clientWidth) { map.invalidateSize(false); draw(v, false); } }).observe(box);
  views.push(v); labels(v); return v;
}

// Where the map ends: just above the collapsed pull-up sheet, so the person's dot is in the middle of what is visible.
function peek(v) {
  const head = v.mode.querySelector(".dhead");
  const h = head ? head.offsetHeight : 0;
  v.area.style.setProperty("--peek", h + "px");
}
function draw(v, animate) {
  peek(v);
  v.map.invalidateSize(false);
  v.ring.setRadius(v.r); v.val.textContent = fmt(v.r); v.range.setAttribute("aria-valuetext", fmt(v.r));
  if (!pos) return;
  const c = [pos.lat, pos.lng];
  v.dot.setLatLng(c); v.ring.setLatLng(c);
  if (!v.map.hasLayer(v.dot)) { v.dot.addTo(v.map); v.ring.addTo(v.map); }
  if (v.follow && v.box.clientWidth) v.map.fitBounds(v.ring.getBounds(), { animate, padding: [6, 6] });
}
function labels(v) {
  v.name.textContent = t("mapRadius"); v.val.textContent = fmt(v.r);
  v.range.setAttribute("aria-label", t("mapRadius"));
  const msg = { wait: t("mapLocating"), denied: t("mapDenied"), unavailable: secureOk() ? t("mapNoGps") : t("mapNeedHttps") }[state];
  v.note.hidden = !msg; v.note.textContent = msg || "";
  if (state === "denied" || state === "unavailable") {
    const b = document.createElement("button"); b.type = "button"; b.className = "map-retry"; b.textContent = t("mapRetry");
    b.onclick = (e) => { e.stopPropagation(); begin(); }; v.note.append(" ", b);
  }
}
function setState(s) { state = s; views.forEach(labels); }

function onFix(p) {
  pos = { lat: p.coords.latitude, lng: p.coords.longitude };
  if (state !== "ok") setState("ok");
  views.forEach((v) => draw(v, false));   // instant refit: tiles for the new zoom load straight away
}
function onFail(e) { setState(e.code === 1 ? "denied" : "unavailable"); }
function begin() {
  if (!secureOk() || !navigator.geolocation) return setState("unavailable");
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  if (!pos) setState("wait");
  watchId = navigator.geolocation.watchPosition(onFix, onFail, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}

let started = false;
export function startMaps() {
  if (started) return; started = true;
  if (!L) return;
  makeView({ modeId: "mode-help", color: "#2563eb", id: "map-help" });     // blue
  makeView({ modeId: "mode-apply", color: "#dc2626", id: "map-apply" });   // red
  onLang(() => views.forEach(labels));
  begin();
}
// (for tests and for the account panel) the latest known position
export const lastPosition = () => pos;
