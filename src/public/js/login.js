import { getLang, setLang, applyLang, t, errText, onLang } from "./i18n.js";
import { uploadPhoto } from "./photo.js";
import { permsDone, markPermsDone, askAll, secureOk } from "./device.js";
const $ = (id) => document.getElementById(id);
const IDS = { lang: "lang-view", login: "login-form", signup: "signup-form", forgot: "forgot-form", recovery: "recovery-view", photo: "photo-view", terms: "terms-view", perms: "perms-view", stay: "stay-view" };
const show = (which) => Object.entries(IDS).forEach(([v, id]) => $(id).classList.toggle("hidden", v !== which));

// Already logged in: go on to the app (or to the terms screen if they haven't accepted yet).
fetch("/api/me").then((r) => (r.ok ? r.json() : null)).then((d) => {
  if (d && $("recovery-view").classList.contains("hidden")) proceed("home");
}).catch(() => {});

document.querySelectorAll("[data-lang]").forEach((b) => (b.onclick = () => { setLang(b.dataset.lang); show("login"); }));
document.querySelectorAll(".change-lang").forEach((a) => (a.onclick = (e) => { e.preventDefault(); show("lang"); }));
$("to-signup").onclick = (e) => { e.preventDefault(); show("signup"); };
$("to-forgot").onclick = (e) => { e.preventDefault(); $("forgot-email").value = $("login-email").value; show("forgot"); };
$("forgot-back").onclick = (e) => { e.preventDefault(); show("login"); };
$("to-login").onclick = (e) => { e.preventDefault(); show("login"); };
applyLang();
show(getLang() ? "login" : "lang");

// After logging in or signing up: show the Terms first if they haven't been accepted, then continue to `next`.
const goNext = (next) => (next === "photo" ? show("photo") : finish());
let me = null, fresh = false;   // fresh = they just logged in / signed up (not an automatic resume)
const toApp = () => (fresh ? show("stay") : (location.href = "/home.html"));
// Last step before the app: ask for location / camera / phone-sharing once on this device.
async function finish() {
  const r = await fetch("/api/me"); if (!r.ok) return show("login");
  me = (await r.json()).user;
  if (permsDone(me.id)) return toApp();
  $("perm-insecure").classList.toggle("hidden", secureOk());
  $("perm-phone").checked = true;
  show("perms");
}
const ST = { granted: ["stGranted", "ok"], denied: ["stDenied", "bad"], unavailable: ["stUnavailable", "bad"] };
const setSt = (id, v) => { const e = $(id); e.textContent = t(ST[v][0]); e.className = "perm-st " + ST[v][1]; };
$("perm-allow").onclick = () => busy($("perms-view"), async () => {
  await askAll((k, v) => setSt(`perm-${k}-st`, v));            // "Allow all": location, camera, microphone
  await post("/api/consent", { sharePhone: $("perm-phone").checked });
  markPermsDone(me.id);
  setTimeout(toApp, 1100);
});
$("perm-skip").onclick = (e) => { e.preventDefault(); markPermsDone(me.id); toApp(); };
const stay = (keep) => busy($("stay-view"), async () => {
  const r = await post("/api/session", { keep });
  if (r.ok) location.href = "/home.html"; else fail($("stay-error"), r);
});
$("stay-yes").onclick = () => stay(true);
$("stay-no").onclick = () => stay(false);
let termsNext = "home";
async function proceed(next) {
  const r = await fetch("/api/me");
  if (!r.ok) return show("login");
  const { user } = await r.json();
  if (user.terms_accepted_at) return goNext(next);
  termsNext = next;
  $("terms-accept").checked = $("terms-age").checked = false; $("terms-btn").disabled = true; $("terms-error").textContent = "";
  show("terms");
}
const syncTerms = () => ($("terms-btn").disabled = !($("terms-accept").checked && $("terms-age").checked));
$("terms-accept").onchange = $("terms-age").onchange = syncTerms;
$("terms-btn").onclick = () => busy($("terms-view"), async () => {
  const r = await post("/api/terms", { accept: $("terms-accept").checked, over16: $("terms-age").checked });
  if (r.ok) return goNext(termsNext);
  fail($("terms-error"), r);
});
$("terms-decline").onclick = async (e) => { e.preventDefault(); await post("/api/logout", {}); show("login"); };

// Real past date, at least 16 years old. Returns an error code or "".
function dobError(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "invalid_dob";
  const [y, m, d] = v.split("-").map(Number), dt = new Date(y, m - 1, d), now = new Date();
  if (y < 1900 || dt.getMonth() !== m - 1 || dt.getDate() !== d || dt > now) return "invalid_dob";
  let age = now.getFullYear() - y;
  if (now.getMonth() < m - 1 || (now.getMonth() === m - 1 && now.getDate() < d)) age--;
  return age < 16 ? "under_age" : "";
}
const validEmail = (v) => /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(v) && !v.includes("..") && v.length <= 254;
// Country of the new account: each country has its own calling code and mobile format (the server holds the exact rules and re-validates).
let countries = [];
const countryNames = () => new Intl.DisplayNames([getLang() === "ne" ? "ne" : "en"], { type: "region" });
function fillCountries() {
  const sel = $("signup-country"), keep = sel.value || "np", dn = countryNames();
  sel.textContent = "";
  countries.map((c) => ({ ...c, name: (() => { try { return dn.of(c.cc.toUpperCase()); } catch { return c.cc.toUpperCase(); } })() }))
    .sort((a, b) => (a.cc === "np" ? -1 : b.cc === "np" ? 1 : a.name.localeCompare(b.name)))
    .forEach((c) => { const o = document.createElement("option"); o.value = c.cc; o.textContent = `${c.name} (${c.dial})`; sel.append(o); });
  sel.value = countries.some((c) => c.cc === keep) ? keep : "np"; showDial();
}
const current = () => countries.find((c) => c.cc === $("signup-country").value);
function showDial() { const c = current(); if (!c) return; $("signup-dial").textContent = c.dial; $("signup-phone").placeholder = c.example || ""; }
fetch("/api/countries").then((r) => r.json()).then((j) => { countries = j.countries || []; fillCountries(); }).catch(() => {});
$("signup-country").addEventListener("change", showDial);
onLang(() => { if (countries.length) fillCountries(); });
// Light check only (digits, sensible length); the server applies the real per-country rule.
const validPhone = (v) => /^\d{6,14}$/.test(v.replace(/[\s().-]/g, "").replace(/^\+/, ""));
const phoneError = () => { const c = current(); return c && c.example ? `${errText("invalid_phone")} (${c.dial} ${c.example})` : errText("invalid_phone"); };

async function post(url, data) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, ...j };
}
async function busy(form, fn) {
  const b = form.querySelector(".btn"); b.disabled = true;
  try { await fn(); } catch { form.querySelector(".error").textContent = errText("network"); }
  finally { b.disabled = false; }
}
const fail = (el, r) => (el.textContent = r.code ? errText(r.code) : errText("server"));

$("login-form").onsubmit = (e) => { e.preventDefault(); busy(e.target, async () => {
  const err = $("login-error"), email = $("login-email").value.trim();
  if (!validEmail(email)) return (err.textContent = errText("invalid_email"));
  if (!$("login-password").value) return (err.textContent = errText("need_password"));
  const r = await post("/api/login", { email, password: $("login-password").value });
  if (r.ok) { fresh = true; return proceed("home"); }
  fail(err, r);
}); };

$("signup-form").onsubmit = (e) => { e.preventDefault(); busy(e.target, async () => {
  const err = $("signup-error"), email = $("signup-email").value.trim();
  if ($("signup-name").value.trim().length < 2) return (err.textContent = errText("invalid_name"));
  if (!validEmail(email)) return (err.textContent = errText("invalid_email"));
  const dobErr = dobError($("signup-dob").value);
  if (dobErr) return (err.textContent = errText(dobErr));
  if (!current()) return (err.textContent = errText("invalid_country"));
  if (!validPhone($("signup-phone").value)) return (err.textContent = phoneError());
  if ($("signup-password").value.length < 8) return (err.textContent = errText("weak_password"));
  const r = await post("/api/signup", { name: $("signup-name").value, email, phone: $("signup-phone").value, country: $("signup-country").value, dateOfBirth: $("signup-dob").value,
    password: $("signup-password").value, language: getLang() });
  if (r.ok) return showRecovery(r.recoveryCodes, true);
  if (r.code === "invalid_phone") return (err.textContent = phoneError());
  fail($("signup-error"), r);
}); };

// The code is shown once; the user must confirm before continuing.
let afterRecovery = "/home.html";
function showRecovery(codes, isSignup = false) {
  fresh = true;
  afterRecovery = isSignup ? "photo" : "/home.html";
  $("recovery-code").innerHTML = ""; codes.forEach((c) => { const d = document.createElement("div"); d.textContent = c; $("recovery-code").appendChild(d); });
  $("copy-code").textContent = t("copy");
  show("recovery");
}
$("copy-code").onclick = async () => {
  const text = [...$("recovery-code").children].map((d) => d.textContent).join("\n");
  let done = false;
  try { await navigator.clipboard.writeText(text); done = true; } catch {}
  if (!done) {                                   // clipboard blocked (plain http, permissions…): copy via a temporary text box
    const ta = document.createElement("textarea"); ta.value = text; ta.style.cssText = "position:fixed;opacity:0;top:0";
    document.body.append(ta); ta.select();
    try { done = document.execCommand("copy"); } catch {}
    ta.remove();
  }
  $("copy-code").textContent = t(done ? "copied" : "copyFail");
};
$("saved-btn").onclick = () => proceed(afterRecovery === "photo" ? "photo" : "home");

// ---- optional profile photo: shrink to a 512px square JPEG in the browser, then upload
$("photo-pick").onclick = () => $("photo-input").click();
$("photo-input").onchange = async () => {
  const err = $("photo-error"); err.textContent = "";
  const f = $("photo-input").files[0]; if (!f) return;
  const r = await uploadPhoto(f);
  if (!r.ok) return (err.textContent = errText(r.code || "server"));
  $("avatar-preview").style.backgroundImage = `url(${r.avatar_url})`; $("avatar-preview").classList.remove("no-photo");
  $("photo-continue").hidden = false; $("photo-skip").classList.add("hidden");
};
$("photo-continue").onclick = () => finish();
$("photo-skip").onclick = (e) => { e.preventDefault(); finish(); };

$("forgot-form").onsubmit = (e) => { e.preventDefault(); busy(e.target, async () => {
  const err = $("forgot-error"), email = $("forgot-email").value.trim();
  if (!validEmail(email)) return (err.textContent = errText("invalid_email"));
  if (!$("forgot-code").value.trim()) return (err.textContent = errText("need_recovery"));
  if ($("forgot-password").value.length < 8) return (err.textContent = errText("weak_password"));
  const r = await post("/api/forgot", { email, recoveryCode: $("forgot-code").value, newPassword: $("forgot-password").value });
  if (r.ok) return showRecovery(r.recoveryCodes);
  fail(err, r);
}); };
