// Jobs posted in "Looking for help", shared with "Apply to help" inside this page.
// Kept in memory only (nothing but account data is stored in the database).
import { t, getLang } from "./i18n.js";

export const jobs = [];
let nextId = 1;
const subs = new Set();
const notify = () => subs.forEach((fn) => fn());
export const onJobsChange = (fn) => subs.add(fn);
export const addJob = (job) => { jobs.push({ id: nextId++, createdAt: Date.now(), ...job }); notify(); };
export const removeJob = (job) => {
  const i = jobs.indexOf(job); if (i >= 0) jobs.splice(i, 1);
  const k = applied.indexOf(job); if (k >= 0) applied.splice(k, 1);       // a deleted job can no longer be applied for
  notify();
};
// Jobs this user pressed "Apply" on (in this page only, like the jobs themselves).
export const applied = [];
export const isApplied = (job) => applied.includes(job);
export const cancelApply = (job) => { const k = applied.indexOf(job); if (k >= 0) { applied.splice(k, 1); notify(); } };
export const applyTo = (job) => { if (jobs.includes(job) && !isApplied(job)) { applied.push(job); notify(); } };

export const PAY_KEY = { fixed: "ptFixed", hourly: "ptHourly", negotiable: "ptNeg" };
export const metaOf = (j) => `NPR ${j.pay} · ${t(PAY_KEY[j.payType])} · ${t("cat_" + j.cat)}`;
export function durationText(min) {
  const [n, key] = min % 1440 === 0 ? [min / 1440, "uDay"] : min % 60 === 0 ? [min / 60, "uHour"] : [min, "uMin"];
  const unit = n === 1 && getLang() !== "ne" ? t(key).replace(/s$/, "") : t(key);   // "1 hour", not "1 hours"
  return `${n} ${unit}`;
}
export const closeText = (ms) =>
  new Date(ms).toLocaleString(getLang() === "ne" ? "ne-NP" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
