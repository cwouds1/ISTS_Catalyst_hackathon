// Tiny translation helper. Language is remembered in this browser and saved to the account at sign-up.
const DICT = {
  en: {
    login: "Login", email: "email address", password: "password", loginBtn: "LOGIN", signUp: "Sign Up",
    fullName: "full name", phone: "phone number (e.g. 98XXXXXXXX)", passwordNew: "password (min 8 characters)",
    signUpBtn: "SIGN UP", backLogin: "Back to Login", changeLang: "Change language", logout: "Log out",
    forgot: "Forgot password?", resetTitle: "Reset password", recoveryCode: "one recovery code (e.g. ABCD1)",
    newPassword: "new password (min 8 characters)", resetBtn: "RESET PASSWORD",
    saveTitle: "Save your recovery codes", saveText: "If you forget your password, any ONE of these 5 codes lets you reset it. They are shown once. Write them down or take a screenshot.",
    copy: "Copy all", copied: "Copied!", savedBtn: "I SAVED IT, CONTINUE",
    "err.recovery_failed": "Email or recovery code is wrong.", "err.recovery_locked": "Too many wrong attempts. Try again in 15 minutes.", "err.need_recovery": "Enter one of your recovery codes.",
    photoTitle: "Add a profile photo", photoText: "Optional. You can add or change it later.", upload: "Upload photo", skip: "Skip for now", cont: "CONTINUE",
    "err.bad_image": "Please choose a valid photo.", "err.image_too_large": "That photo is too large.",
    myDetails: "My details", lblName: "Name", lblEmail: "Email", lblPhone: "Phone", lblLang: "Language", langName: "English", noPhoto: "No profile photo",
    modeHelp: "LOOKING FOR HELP", modeApply: "APPLY TO HELP",
    helpTitle: "Looking for help", helpSub: "Post a small job and let nearby people apply.",
    applyTitle: "Apply to help", applySub: "Find nearby jobs and offer your help.",
    mapSoon: "Map comes next", mapSoonSub: "Nearby workers and tasks will appear here.",
    myTasks: "Your tasks", myTasksEmpty: "You haven't posted any task yet.", postTask: "Post a task", soon: "Coming soon",
    nearbyTasks: "Nearby tasks", nearbyEmpty: "No tasks to show yet.", fCategory: "Category", fDistance: "Distance", fPay: "Pay", fTime: "Time",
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
    forgot: "पासवर्ड बिर्सनुभयो?", resetTitle: "पासवर्ड रिसेट", recoveryCode: "एउटा रिकभरी कोड (जस्तै ABCD1)",
    newPassword: "नयाँ पासवर्ड (कम्तीमा ८ अक्षर)", resetBtn: "पासवर्ड रिसेट गर्नुहोस्",
    saveTitle: "आफ्ना रिकभरी कोडहरू सुरक्षित राख्नुहोस्", saveText: "पासवर्ड बिर्सिएमा यी ५ कोडमध्ये कुनै एउटाले पासवर्ड रिसेट गर्न दिन्छ। यी एक पटक मात्र देखाइन्छन्। कतै लेखेर राख्नुहोस् वा स्क्रिनसट लिनुहोस्।",
    copy: "कपी", copied: "कपी भयो!", savedBtn: "मैले सुरक्षित राखें, अगाडि बढ्नुहोस्",
    "err.recovery_failed": "इमेल वा रिकभरी कोड मिलेन।", "err.recovery_locked": "धेरै गलत प्रयास भयो। १५ मिनेटपछि फेरि प्रयास गर्नुहोस्।", "err.need_recovery": "आफ्नो रिकभरी कोड लेख्नुहोस्।",
    photoTitle: "प्रोफाइल फोटो थप्नुहोस्", photoText: "ऐच्छिक। पछि पनि थप्न वा बदल्न सकिन्छ।", upload: "फोटो अपलोड गर्नुहोस्", skip: "अहिले छोड्नुहोस्", cont: "अगाडि बढ्नुहोस्",
    "err.bad_image": "कृपया मान्य फोटो छान्नुहोस्।", "err.image_too_large": "फोटो धेरै ठूलो छ।",
    myDetails: "मेरो विवरण", lblName: "नाम", lblEmail: "इमेल", lblPhone: "फोन", lblLang: "भाषा", langName: "नेपाली", noPhoto: "प्रोफाइल फोटो छैन",
    modeHelp: "मद्दत चाहियो", modeApply: "मद्दत गर्न आवेदन",
    helpTitle: "मद्दत चाहियो", helpSub: "सानो काम राख्नुहोस् र नजिकका मानिसलाई आवेदन दिन दिनुहोस्।",
    applyTitle: "मद्दत गर्न आवेदन", applySub: "नजिकका काम खोज्नुहोस् र आफ्नो सहयोग प्रस्ताव गर्नुहोस्।",
    mapSoon: "नक्सा अर्को चरणमा आउँछ", mapSoonSub: "नजिकका कामदार र कामहरू यहाँ देखिनेछन्।",
    myTasks: "तपाईंका कामहरू", myTasksEmpty: "तपाईंले अहिलेसम्म कुनै काम राख्नुभएको छैन।", postTask: "काम राख्नुहोस्", soon: "छिट्टै आउँदैछ",
    nearbyTasks: "नजिकका कामहरू", nearbyEmpty: "अहिले देखाउन कुनै काम छैन।", fCategory: "वर्ग", fDistance: "दूरी", fPay: "भुक्तानी", fTime: "समय",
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
