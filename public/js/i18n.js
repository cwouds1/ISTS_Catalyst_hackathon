// Tiny translation helper. Language is remembered in this browser and saved to the account at sign-up.
const DICT = {
  en: {
    login: "Login", email: "email address", password: "password", loginBtn: "LOGIN", signUp: "Sign Up",
    fullName: "full name", phone: "phone number (e.g. 98XXXXXXXX)", passwordNew: "password (min 8 characters)",
    signUpBtn: "SIGN UP", backLogin: "Back to Login", changeLang: "Change language", logout: "Log out",
    "err.invalid_name": "Enter your name.", "err.invalid_email": "Enter a valid email address.",
    "err.invalid_phone": "Enter a valid Nepal mobile number (e.g. 98XXXXXXXX).",
    "err.weak_password": "Password must be at least 8 characters.", "err.need_password": "Enter your password.",
    "err.email_taken": "An account with this email already exists.", "err.phone_taken": "This phone number is already registered.",
    "err.bad_credentials": "Wrong email or password.", "err.suspended": "This account is suspended.",
    "err.rate_limited": "Too many attempts. Try again in a minute.", "err.network": "Cannot reach the server.",
    "err.server": "Something went wrong on the server.",
  },
  ne: {
    login: "लगइन", email: "इमेल ठेगाना", password: "पासवर्ड", loginBtn: "लगइन गर्नुहोस्", signUp: "साइन अप",
    fullName: "पूरा नाम", phone: "फोन नम्बर (जस्तै 98XXXXXXXX)", passwordNew: "पासवर्ड (कम्तीमा ८ अक्षर)",
    signUpBtn: "साइन अप गर्नुहोस्", backLogin: "लगइनमा फर्कनुहोस्", changeLang: "भाषा परिवर्तन", logout: "लगआउट",
    "err.invalid_name": "कृपया आफ्नो नाम लेख्नुहोस्।", "err.invalid_email": "मान्य इमेल ठेगाना लेख्नुहोस्।",
    "err.invalid_phone": "मान्य नेपाली मोबाइल नम्बर लेख्नुहोस् (जस्तै 98XXXXXXXX)।",
    "err.weak_password": "पासवर्ड कम्तीमा ८ अक्षरको हुनुपर्छ।", "err.need_password": "आफ्नो पासवर्ड लेख्नुहोस्।",
    "err.email_taken": "यो इमेलबाट खाता पहिल्यै छ।", "err.phone_taken": "यो फोन नम्बर पहिल्यै दर्ता भइसकेको छ।",
    "err.bad_credentials": "इमेल वा पासवर्ड मिलेन।", "err.suspended": "यो खाता निलम्बन गरिएको छ।",
    "err.rate_limited": "धेरै प्रयास भयो। एक मिनेटपछि फेरि प्रयास गर्नुहोस्।", "err.network": "सर्भरसँग जोड्न सकिएन।",
    "err.server": "सर्भरमा समस्या आयो।",
  },
};
export const getLang = () => { const l = localStorage.getItem("lang"); return l === "en" || l === "ne" ? l : null; };
export const setLang = (l) => { localStorage.setItem("lang", l); applyLang(); };
export const t = (k) => DICT[getLang() || "en"][k] ?? DICT.en[k] ?? k;
export const errText = (code) => t("err." + code);
export function applyLang() {
  document.documentElement.lang = getLang() || "en";
  document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => (el.placeholder = t(el.dataset.i18nPh)));
}
