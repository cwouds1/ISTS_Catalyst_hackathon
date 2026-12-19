const $ = (id) => document.getElementById(id);
fetch("/api/me").then((r) => { if (r.ok) location.href = "/home.html"; }).catch(() => {});
const show = (which) => ["login", "signup"].forEach((v) => $(v + "-form").classList.toggle("hidden", v !== which));
$("to-signup").onclick = (e) => { e.preventDefault(); show("signup"); };
$("to-login").onclick = (e) => { e.preventDefault(); show("login"); };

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
  try { await fn(); } catch { form.querySelector(".error").textContent = "Cannot reach the server."; }
  finally { b.disabled = false; }
}

$("login-form").onsubmit = (e) => { e.preventDefault(); busy(e.target, async () => {
  const err = $("login-error"), email = $("login-email").value.trim();
  if (!validEmail(email)) return (err.textContent = "Enter a valid email address.");
  if (!$("login-password").value) return (err.textContent = "Enter your password.");
  const r = await post("/api/login", { email, password: $("login-password").value });
  if (r.ok) return (location.href = "/home.html");
  err.textContent = r.error;
}); };

$("signup-form").onsubmit = (e) => { e.preventDefault(); busy(e.target, async () => {
  const err = $("signup-error"), email = $("signup-email").value.trim();
  if ($("signup-name").value.trim().length < 2) return (err.textContent = "Enter your name.");
  if (!validEmail(email)) return (err.textContent = "Enter a valid email address.");
  if (!validPhone($("signup-phone").value)) return (err.textContent = "Enter a valid Nepal mobile number (e.g. 98XXXXXXXX).");
  if ($("signup-password").value.length < 8) return (err.textContent = "Password must be at least 8 characters.");
  const r = await post("/api/signup", { name: $("signup-name").value, email, phone: $("signup-phone").value, password: $("signup-password").value });
  if (r.ok) return (location.href = "/home.html");
  err.textContent = r.error;
}); };
