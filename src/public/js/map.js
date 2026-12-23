// Live street map (Leaflet + OpenStreetMap) for both modes. The signed-in person is the dot in the middle:
// blue in "Looking for Help", red in "Apply to Help". A radius slider (300 m – 3 km) at the bottom right
// draws a circle around them and zooms the map so exactly that area is visible.
import { t, onLang, getLang } from "./i18n.js";
import { secureOk } from "./device.js";
import { state, onChange, onPeople, refresh } from "./store.js";
import { lookup, countryList } from "./place.js";

const L = window.L;                                   // Leaflet, loaded from /vendor/leaflet/leaflet.js
const $ = (id) => document.getElementById(id);
const DEFAULT_CENTER = [27.7172, 85.324];             // Kathmandu, shown only until the first GPS fix
const MIN_R = 300, STEP = 100, START_R = 1000;
const maxR = () => (myCc === "np" ? 15000 : 5000);     // Nepal: 300 m to 15 km; everywhere else: 300 m to 5 km
// Who is shown: "near" = inside the radius circle (the normal way, e.g. in Nepal), "country" = everyone in one chosen country, "world" = everyone.
let scope = "near", pickedCc = null, myCc = null, myPlaceAt = null;
const fmt = (m) => (m < 1000 ? `${m} ${t("mapM")}` : `${+(m / 1000).toFixed(1)} ${t("mapKm")}`);

const MODE_COLOR = { help: "#2563eb", apply: "#dc2626" };   // blue = Looking for Help, red = Apply to Help
const views = [];        // one per mode
const APPROX_M = 250;    // radius of the dashed "somewhere around here" circle drawn under other people's markers
let pos = null;          // latest { lat, lng }
let watchId = null, gps = "idle";   // idle | wait | ok | denied | unavailable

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
    <input type="range" id="${id}-r" min="${MIN_R}" max="${maxR()}" step="${STEP}" value="${START_R}">
    <select class="scope-sel"></select><select class="cty-sel" hidden></select><div class="scope-note"></div>`;
  area.append(ctl);
  const scopeSel = ctl.querySelector(".scope-sel"), ctySel = ctl.querySelector(".cty-sel"), scopeNote = ctl.querySelector(".scope-note");
  const range = ctl.querySelector("input[type=range]"), val = ctl.querySelector(".r-val"), name = ctl.querySelector(".r-name");
  L.DomEvent.disableClickPropagation(ctl); L.DomEvent.disableScrollPropagation(ctl);

  // status chip (finding location / blocked)
  const note = document.createElement("div"); note.className = "map-note"; note.hidden = true; area.append(note);

  const others = L.layerGroup().addTo(map);     // other people / jobs (approximate spots only)
  const routeLayer = L.layerGroup().addTo(map); // accepted job: way to the poster / live helper
  const panel = document.createElement("div"); panel.className = "route-panel"; panel.hidden = true; area.append(panel);
  L.DomEvent.disableClickPropagation(panel);
  const v = { mode, area, box, map, dot, ring, scopeSel, ctySel, scopeNote, range, val, name, note, color, others, routeLayer, panel, kind: modeId === "mode-help" ? "help" : "apply", r: START_R, follow: true };
  scopeSel.addEventListener("change", () => setScope(scopeSel.value, null));
  ctySel.addEventListener("change", () => setScope("country", ctySel.value));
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
  if (!pos) return drawOthers(v);
  const c = [pos.lat, pos.lng], near = scope === "near";
  v.dot.setLatLng(c); v.ring.setLatLng(c);
  if (!v.map.hasLayer(v.dot)) v.dot.addTo(v.map);
  if (near && !v.map.hasLayer(v.ring)) v.ring.addTo(v.map);
  if (!near && v.map.hasLayer(v.ring)) v.map.removeLayer(v.ring);      // a radius circle means nothing when the whole country / world is shown
  if (near && v.follow && v.box.clientWidth) v.map.fitBounds(v.ring.getBounds(), { animate, padding: [6, 6] });
  drawOthers(v);
}

// ---- other people on the map: always APPROXIMATE spots (the server never sends exact ones) ----
// "Looking for Help" map -> red: helpers who applied to my jobs, and people currently in "Apply to Help".
// "Apply to Help" map   -> blue: jobs posted nearby, and people currently in "Looking for Help".
const dashed = (c, color) => L.circle(c, { radius: APPROX_M, color, weight: 1, opacity: .7, dashArray: "4 4", fillColor: color, fillOpacity: .08, interactive: false });
function pin(v, c, color, cls, lines) {
  const m = L.marker(c, { icon: L.divIcon({ className: "other-pin " + cls, html: `<span style="--pin:${color}"></span>`, iconSize: [18, 18], iconAnchor: [9, 9] }), keyboard: false });
  const box = document.createElement("div"); box.className = "map-pop";
  lines.forEach(([text, strong]) => { const p = document.createElement(strong ? "b" : "span"); p.textContent = text; box.append(p, document.createElement("br")); });
  box.lastChild.remove();
  m.bindPopup(box); v.others.addLayer(dashed(c, color)); v.others.addLayer(m);
}
function drawOthers(v) {
  v.others.clearLayers();
  drawAccepted(v);
  const me = pos ? L.latLng(pos.lat, pos.lng) : null, pts = [];
  // radius -> only what is inside the circle; country -> everyone in that country; worldwide -> everyone
  const within = (l, cc) => !!l && (scope === "world" || (scope === "country" ? !!cc && cc === pickedCc : !!me && me.distanceTo([l.lat, l.lng]) <= v.r));
  const near = (l, cc) => { const ok = within(l, cc); if (ok) pts.push([l.lat, l.lng]); return ok; };
  const mineNear = (l) => { const ok = !!l && (scope !== "near" || (!!me && me.distanceTo([l.lat, l.lng]) <= v.r)); if (ok) pts.push([l.lat, l.lng]); return ok; };   // helpers who applied to MY job are always shown, wherever they are
  const approxNote = t("mapApprox");
  if (v.kind === "help") {
    const color = MODE_COLOR.apply, seen = new Set(state.live.map((l) => l.userId));   // a helper I can follow live is not also drawn as a vague dot
    state.mine.forEach((j) => j.applicants.forEach((a) => {
      if (seen.has(a.userId)) return;
      seen.add(a.userId);
      if (mineNear(a.loc)) pin(v, [a.loc.lat, a.loc.lng], color, "person", [[a.name, true], [`${t("mapApplied")}: ${j.title}`], [approxNote]]);
    }));
    state.people.filter((p) => p.mode === "apply" && !seen.has(p.userId) && near(p, p.cc)).forEach((p) => pin(v, [p.lat, p.lng], color, "person", [[t("mapSomeoneApply"), true], [approxNote]]));
  } else {
    const color = MODE_COLOR.help, creators = new Set(), jobs = new Map();
    [...state.open, ...state.applied].forEach((j) => jobs.set(j.id, j));
    jobs.forEach((j) => {
      creators.add(j.creatorId);
      if (near(j.loc, j.cc)) pin(v, [j.loc.lat, j.loc.lng], color, "job", [[j.title, true], [`NPR ${j.pay}`], [approxNote]]);
    });
    state.people.filter((p) => p.mode === "help" && !creators.has(p.userId) && near(p, p.cc)).forEach((p) => pin(v, [p.lat, p.lng], color, "person", [[t("mapSomeoneHelp"), true], [approxNote]]));
  }
  scopeInfo(v, pts);
}
// What the scope shows right now ("12 on the map in Nepal"), and for country / worldwide: zoom the map out to all of them.
function scopeInfo(v, pts) {
  const near = scope === "near", name = scope === "world" ? t("scopeWorld") : (countries.find((c) => c.cc === pickedCc) || {}).name || "";
  v.scopeNote.textContent = near ? "" : `${pts.length} · ${name}`;
  if (near) { v.fitSig = null; return; }
  const sig = scope + pickedCc + pts.length;
  if (!v.follow || sig === v.fitSig || !v.box.clientWidth) return;
  v.fitSig = sig;
  const all = pos && (scope === "world" || pickedCc === myCc) ? [...pts, [pos.lat, pos.lng]] : pts;
  if (all.length) v.map.fitBounds(L.latLngBounds(all), { animate: false, padding: [40, 40], maxZoom: 12 });
  else v.map.setView(pos ? [pos.lat, pos.lng] : DEFAULT_CENTER, 3, { animate: false });
}
// ---- who to show: nearby (radius), one country, or the whole world ----
let countries = countryList("en");
function setScope(next, cc) {
  scope = next;
  if (next === "country") pickedCc = cc || pickedCc || myCc || "np";
  views.forEach((v) => { v.follow = true; v.fitSig = null; labels(v); draw(v, false); });
}

// ---- after a job is accepted ----
// Helper ("Apply to Help" map): the way to the poster's place, with distance and time.
// Poster ("Looking for Help" map): the accepted helper's LIVE position (shared only between these two, only while the job is active).
const PROFILES = { foot: "routed-foot", bike: "routed-bike", car: "routed-car" };   // free OpenStreetMap routing servers
let profile = localStorage.getItem("route_profile");
if (!PROFILES[profile]) profile = "car";
const routes = new Map();                       // jobId -> { key, ok, coords, dist, dur, fitted, at, busy }
const fmtDist = (m) => (m < 1000 ? `${Math.round(m)} ${t("mapM")}` : `${(m / 1000).toFixed(1)} ${t("mapKm")}`);
const fmtMin = (s) => (s < 90 ? `1 ${t("routeMin")}` : s < 3600 ? `${Math.round(s / 60)} ${t("routeMin")}` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} ${t("routeMin")}`);

async function fetchRoute(from, to) {
  const u = `https://routing.openstreetmap.de/${PROFILES[profile]}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
  const r = await fetch(u); if (!r.ok) throw new Error("route");
  const j = await r.json(); if (j.code !== "Ok" || !j.routes?.[0]) throw new Error("route");
  const rt = j.routes[0];
  return { coords: rt.geometry.coordinates.map(([x, y]) => [y, x]), dist: rt.distance, dur: rt.duration };
}
function ensureRoute(v, j) {
  if (!pos) return;
  const key = [profile, Math.round(pos.lat / 0.0015), Math.round(pos.lng / 0.0015), j.partner.lat, j.partner.lng].join("|");   // new route when I have moved ~150 m
  let r = routes.get(j.id); if (!r) routes.set(j.id, (r = { fitted: false }));
  if (r.key === key || r.busy || Date.now() - (r.at || 0) < 15_000) return;
  r.busy = true; r.at = Date.now();
  fetchRoute(pos, j.partner).then((d) => Object.assign(r, d, { ok: true }), () => { r.ok = false; })
    .finally(() => { r.busy = false; r.key = key; drawOthers(v); });
}
function fitTo(v, points) { if (!v.box.clientWidth) return; v.follow = false; v.map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [44, 44], paddingBottomRight: [44, 150], animate: false }); }   // bottom padding keeps the route clear of the panel and slider
const homeIcon = L.divIcon({ className: "home-pin", html: "<span>🏠</span>", iconSize: [34, 34], iconAnchor: [17, 17] });
const liveIcon = (color) => L.divIcon({ className: "live-pin", html: `<span style="--pin:${color}"></span>`, iconSize: [24, 24], iconAnchor: [12, 12] });

function setPanel(v, rows, withModes) {
  const p = v.panel, sig = JSON.stringify([rows.map((r) => [r.title, r.sub]), withModes, profile]);
  p.hidden = !rows.length;
  if (p._sig === sig) return;                   // unchanged: leave the buttons alone (a rebuild mid-click would swallow it)
  p._sig = sig; p.textContent = "";
  rows.forEach((r) => {
    const row = document.createElement("div"); row.className = "rp-row";
    const txt = document.createElement("div"); txt.className = "rp-txt";
    const b = document.createElement("b"); b.textContent = r.title; const s = document.createElement("span"); s.textContent = r.sub; txt.append(b, s);
    const go = document.createElement("button"); go.type = "button"; go.className = "rp-show"; go.textContent = t("routeShow"); go.onclick = r.show;
    row.append(txt, go); p.append(row);
  });
  if (withModes && rows.length) {
    const g = document.createElement("div"); g.className = "rp-modes"; g.setAttribute("role", "group");
    [["foot", "routeWalk"], ["bike", "routeBike"], ["car", "routeDrive"]].forEach(([k, label]) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = t(label); b.setAttribute("aria-pressed", String(k === profile));
      b.onclick = () => { profile = k; localStorage.setItem("route_profile", k); routes.forEach((r) => { r.key = null; r.at = 0; }); drawOthers(v); };
      g.append(b);
    });
    p.append(g);
  }
}
function drawAccepted(v) {
  v.routeLayer.clearLayers();
  const rows = [];
  if (v.kind === "apply") {
    state.applied.filter((j) => j.myStatus === "ACCEPTED" && j.status === "ASSIGNED" && j.partner && j.partner.lat != null).forEach((j) => {
      const dest = [j.partner.lat, j.partner.lng];
      const m = L.marker(dest, { icon: homeIcon, keyboard: false, zIndexOffset: 500 });
      const pop = document.createElement("div"); pop.className = "map-pop";
      const b = document.createElement("b"); b.textContent = j.title; const s = document.createElement("span"); s.textContent = j.partner.name; pop.append(b, document.createElement("br"), s);
      m.bindPopup(pop); v.routeLayer.addLayer(m);
      ensureRoute(v, j);
      const r = routes.get(j.id) || {};
      if (pos && r.ok) v.routeLayer.addLayer(L.polyline(r.coords, { color: MODE_COLOR.help, weight: 6, opacity: .85, lineCap: "round", interactive: false }));
      else if (pos) v.routeLayer.addLayer(L.polyline([[pos.lat, pos.lng], dest], { color: MODE_COLOR.help, weight: 4, opacity: .8, dashArray: "8 8", interactive: false }));
      const straight = pos ? L.latLng(pos.lat, pos.lng).distanceTo(dest) : null;
      const pts = () => (r.ok ? [...r.coords, ...(pos ? [[pos.lat, pos.lng]] : [])] : [dest, ...(pos ? [[pos.lat, pos.lng]] : [])]);
      if (pos && r.key && !r.fitted && v.box.clientWidth) { r.fitted = true; fitTo(v, pts()); }   // first time the way is known and the map is on screen: show all of it
      rows.push({ title: `${t("routeTo")}: ${j.partner.name} — ${j.title}`,
        sub: r.ok ? `${fmtDist(r.dist)} · ${fmtMin(r.dur)}` : pos ? (r.key ? `${fmtDist(straight)} · ${t("routeFail")}` : t("mapLocating")) : t("mapLocating"),
        show: () => fitTo(v, pts()) });
    });
  } else {
    state.live.forEach((l) => {
      const m = L.marker([l.lat, l.lng], { icon: liveIcon(MODE_COLOR.apply), keyboard: false, zIndexOffset: 900 });
      const pop = document.createElement("div"); pop.className = "map-pop";
      const b = document.createElement("b"); b.textContent = l.name; const s = document.createElement("span"); s.textContent = t("routeOnWay"); pop.append(b, document.createElement("br"), s);
      m.bindPopup(pop); v.routeLayer.addLayer(m);
      const d = pos ? L.latLng(pos.lat, pos.lng).distanceTo([l.lat, l.lng]) : null;
      rows.push({ title: `${l.name} ${t("routeOnWay")}`, sub: d === null ? "" : `${fmtDist(d)} ${t("routeAway")}`,
        show: () => fitTo(v, [[l.lat, l.lng], ...(pos ? [[pos.lat, pos.lng]] : [])]) });
    });
  }
  setPanel(v, rows, v.kind === "apply");
}

// ---- tell the server where I am (approximately shown to others) and in which mode ----
let lastSent = 0, lastMode = "";
function report(force) {
  if (!pos) return;
  const mode = document.body.dataset.mode, now = Date.now();
  const gap = state.applied.some((j) => j.myStatus === "ACCEPTED" && j.status === "ASSIGNED") ? 4_000 : 20_000;   // an accepted helper is followed live
  if (!force && now - lastSent < gap && mode === lastMode) return;
  lastSent = now; lastMode = mode;
  fetch("/api/presence", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, lat: pos.lat, lng: pos.lng, cc: myCc }) }).catch(() => {});
}
function labels(v) {
  v.name.textContent = t("mapRadius"); v.val.textContent = fmt(v.r);
  v.range.setAttribute("aria-label", t("mapRadius"));
  countries = countryList(getLang());
  v.scopeSel.textContent = "";
  [["near", t("scopeNear")], ["country", t("scopeCountry")], ["world", t("scopeWorld")]].forEach(([k, n]) => { const o = document.createElement("option"); o.value = k; o.textContent = n; v.scopeSel.append(o); });
  v.scopeSel.value = scope; v.scopeSel.setAttribute("aria-label", t("scopeLabel"));
  v.ctySel.textContent = "";
  countries.forEach((c) => { const o = document.createElement("option"); o.value = c.cc; o.textContent = c.name; v.ctySel.append(o); });
  v.ctySel.value = pickedCc || myCc || "np"; v.ctySel.hidden = scope !== "country"; v.ctySel.setAttribute("aria-label", t("scopeCountry"));
  v.range.max = String(maxR()); if (v.r > maxR()) { v.r = maxR(); v.range.value = String(v.r); }
  v.range.hidden = scope !== "near"; v.name.parentElement.hidden = scope !== "near";
  const msg = { wait: t("mapLocating"), denied: t("mapDenied"), unavailable: secureOk() ? t("mapNoGps") : t("mapNeedHttps") }[gps];
  v.note.hidden = !msg; v.note.textContent = msg || "";
  if (gps === "denied" || gps === "unavailable") {
    const b = document.createElement("button"); b.type = "button"; b.className = "map-retry"; b.textContent = t("mapRetry");
    b.onclick = (e) => { e.stopPropagation(); begin(); }; v.note.append(" ", b);
  }
}
function setState(s) { gps = s; views.forEach(labels); }

function onFix(p) {
  pos = { lat: p.coords.latitude, lng: p.coords.longitude };
  if (gps !== "ok") setState("ok");
  views.forEach((v) => draw(v, false));   // instant refit: tiles for the new zoom load straight away
  findMyCountry();
  report(false);
}
// My own country (from my position): sent with my presence so people elsewhere can find me by country; also the default for "Country".
function findMyCountry() {
  if (!pos || (myPlaceAt && L.latLng(pos.lat, pos.lng).distanceTo(myPlaceAt) < 2000)) return;
  myPlaceAt = L.latLng(pos.lat, pos.lng);
  lookup(pos.lat, pos.lng).then((pl) => {
    if (!pl || !pl.cc) { myPlaceAt = null; return; }
    const first = !myCc; myCc = pl.cc; if (first && !pickedCc) pickedCc = myCc;
    views.forEach(labels); report(true);
  });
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
  makeView({ modeId: "mode-help", color: MODE_COLOR.help, id: "map-help" });     // blue
  makeView({ modeId: "mode-apply", color: MODE_COLOR.apply, id: "map-apply" });   // red
  onLang(() => { views.forEach(labels); views.forEach(drawOthers); });
  onChange(() => views.forEach(drawOthers)); onPeople(() => views.forEach(drawOthers));
  new MutationObserver(() => report(true)).observe(document.body, { attributes: true, attributeFilter: ["data-mode"] });   // switching tab = switching what others see
  setInterval(() => { if (!document.hidden) report(false); }, 4_000);     // heartbeat: stay visible (report() decides how often to really send)
  setInterval(() => refresh(), 30_000);                                    // notice people who left
  window.addEventListener("pagehide", () => navigator.sendBeacon?.("/api/presence", new Blob([JSON.stringify({ mode: null })], { type: "application/json" })));
  begin();
}
// (for tests and for the account panel) the latest known position
export const lastPosition = () => pos;
export const myCountry = () => myCc;
