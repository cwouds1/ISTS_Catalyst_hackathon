// UI-only for now: real authentication is added in Phase 2.
const $ = (id) => document.getElementById(id);
const show = (which) => {
  $("login-form").classList.toggle("hidden", which !== "login");
  $("signup-form").classList.toggle("hidden", which !== "signup");
};
$("to-signup").onclick = (e) => { e.preventDefault(); show("signup"); };
$("to-login").onclick = (e) => { e.preventDefault(); show("login"); };

const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

$("login-form").onsubmit = (e) => {
  e.preventDefault();
  const err = $("login-error");
  if (!validEmail($("login-email").value.trim())) return (err.textContent = "Enter a valid email address.");
  if (!$("login-password").value) return (err.textContent = "Enter your password.");
  err.textContent = "Login will be connected to the server in Phase 2.";
};

$("signup-form").onsubmit = (e) => {
  e.preventDefault();
  const err = $("signup-error");
  if ($("signup-name").value.trim().length < 2) return (err.textContent = "Enter your name.");
  if (!validEmail($("signup-email").value.trim())) return (err.textContent = "Enter a valid email address.");
  if ($("signup-password").value.length < 8) return (err.textContent = "Password must be at least 8 characters.");
  err.textContent = "Sign-up will be connected to the server in Phase 2.";
};
