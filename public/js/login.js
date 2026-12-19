import { getLang, setLang, applyLang, t, errText } from "./i18n.js";
import { permsDone, markPermsDone, askLocation, askCamera, secureOk } from "./device.js";
const $ = (id) => document.getElementById(id);
const IDS = { lang: "lang-view", login: "login-form", signup: "signup-form", forgot: "forgot-form", recovery: "recovery-view", photo: "photo-view", terms: "terms-view", perms: "perms-view" };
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
let me = null;
// Last step before the app: ask for location / camera / phone-sharing once on this device.
async function finish() {
  const r = await fetch("/api/me"); if (!r.ok) return show("login");
  me = (await r.json()).user;
  if (permsDone(me.id)) return (location.href = "/home.html");
  $("perm-insecure").classList.toggle("hidden", secureOk());
  $("perm-phone").checked = true;
  show("perms");
}
const ST = { granted: ["stGranted", "ok"], denied: ["stDenied", "bad"], unavailable: ["stUnavailable", "bad"] };
const setSt = (id, v) => { const e = $(id); e.textContent = t(ST[v][0]); e.className = "perm-st " + ST[v][1]; };
$("perm-allow").onclick = () => busy($("perms-view"), async () => {
  setSt("perm-loc-st", await askLocation());
  setSt("perm-cam-st", await askCamera());
  await post("/api/consent", { sharePhone: $("perm-phone").checked });
  markPermsDone(me.id);
  setTimeout(() => (location.href = "/home.html"), 1100);
});
$("perm-skip").onclick = (e) => { e.preventDefault(); markPermsDone(me.id); location.href = "/home.html"; };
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
const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
// Nepal mobile: 10 digits starting 97/98, optional +977 prefix. Server re-validates.
const validPhone = (v) => /^9[78]\d{8}$/.test(v.replace(/[\s-]/g, "").replace(/^\+?977/, ""));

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
  if (r.ok) return proceed("home");
  fail(err, r);
}); };

$("signup-form").onsubmit = (e) => { e.preventDefault(); busy(e.target, async () => {
  const err = $("signup-error"), email = $("signup-email").value.trim();
  if ($("signup-name").value.trim().length < 2) return (err.textContent = errText("invalid_name"));
  if (!validEmail(email)) return (err.textContent = errText("invalid_email"));
  const dobErr = dobError($("signup-dob").value);
  if (dobErr) return (err.textContent = errText(dobErr));
  if (!validPhone($("signup-phone").value)) return (err.textContent = errText("invalid_phone"));
  if ($("signup-password").value.length < 8) return (err.textContent = errText("weak_password"));
  const r = await post("/api/signup", { name: $("signup-name").value, email, phone: $("signup-phone").value, dateOfBirth: $("signup-dob").value,
    password: $("signup-password").value, language: getLang() });
  if (r.ok) return showRecovery(r.recoveryCodes, true);
  fail($("signup-error"), r);
}); };

// The code is shown once; the user must confirm before continuing.
let afterRecovery = "/home.html";
function showRecovery(codes, isSignup = false) {
  afterRecovery = isSignup ? "photo" : "/home.html";
  $("recovery-code").innerHTML = ""; codes.forEach((c) => { const d = document.createElement("div"); d.textContent = c; $("recovery-code").appendChild(d); });
  $("copy-code").textContent = t("copy");
  show("recovery");
}
$("copy-code").onclick = () => navigator.clipboard?.writeText([...$("recovery-code").children].map((d) => d.textContent).join("\n")).then(() => ($("copy-code").textContent = t("copied")));
$("saved-btn").onclick = () => proceed(afterRecovery === "photo" ? "photo" : "home");

// ---- optional profile photo: shrink to a 512px square JPEG in the browser, then upload
const toJpeg = (file) => new Promise((resolve, reject) => {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const side = Math.min(img.naturalWidth, img.naturalHeight), size = Math.min(512, side);
    const c = document.createElement("canvas"); c.width = c.height = size;
    c.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    URL.revokeObjectURL(url);
    c.toBlob((b) => (b ? resolve(b) : reject()), "image/jpeg", 0.85);
  };
  img.onerror = reject; img.src = url;
});
$("photo-pick").onclick = () => $("photo-input").click();
$("photo-input").onchange = async () => {
  const err = $("photo-error"); err.textContent = "";
  const f = $("photo-input").files[0]; if (!f) return;
  if (!f.type.startsWith("image/")) return (err.textContent = errText("bad_image"));
  try {
    const blob = await toJpeg(f);
    const r = await fetch("/api/avatar", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return (err.textContent = j.code ? errText(j.code) : errText("server"));
    $("avatar-preview").style.backgroundImage = `url(${j.avatar_url})`;
    $("photo-continue").hidden = false; $("photo-skip").classList.add("hidden");
  } catch { err.textContent = errText("bad_image"); }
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
