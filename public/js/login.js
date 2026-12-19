import { getLang, setLang, applyLang, t, errText } from "./i18n.js";
const $ = (id) => document.getElementById(id);
const VIEWS = ["lang", "login", "signup"];
const show = (which) => VIEWS.forEach((v) => $(v + (v === "lang" ? "-view" : "-form")).classList.toggle("hidden", v !== which));

fetch("/api/me").then((r) => { if (r.ok) location.href = "/home.html"; }).catch(() => {});

document.querySelectorAll("[data-lang]").forEach((b) => (b.onclick = () => { setLang(b.dataset.lang); show("login"); }));
document.querySelectorAll(".change-lang").forEach((a) => (a.onclick = (e) => { e.preventDefault(); show("lang"); }));
$("to-signup").onclick = (e) => { e.preventDefault(); show("signup"); };
$("to-login").onclick = (e) => { e.preventDefault(); show("login"); };
applyLang();
show(getLang() ? "login" : "lang");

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
  if (r.ok) return (location.href = "/home.html");
  fail(err, r);
}); };

$("signup-form").onsubmit = (e) => { e.preventDefault(); busy(e.target, async () => {
  const err = $("signup-error"), email = $("signup-email").value.trim();
  if ($("signup-name").value.trim().length < 2) return (err.textContent = errText("invalid_name"));
  if (!validEmail(email)) return (err.textContent = errText("invalid_email"));
  if (!validPhone($("signup-phone").value)) return (err.textContent = errText("invalid_phone"));
  if ($("signup-password").value.length < 8) return (err.textContent = errText("weak_password"));
  const r = await post("/api/signup", { name: $("signup-name").value, email, phone: $("signup-phone").value,
    password: $("signup-password").value, language: getLang() });
  if (r.ok) return (location.href = "/home.html");
  fail($("signup-error"), r);
}); };
