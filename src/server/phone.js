// Per-country mobile number rules (libphonenumber-js): each country has its own international calling code and number format.
import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, getExampleNumber } from "libphonenumber-js/max";
import examples from "libphonenumber-js/examples.mobile.json";

export const COUNTRIES = getCountries().map((c) => {
  const ex = getExampleNumber(c, examples);
  return { cc: c.toLowerCase(), dial: "+" + getCountryCallingCode(c), example: ex ? ex.formatNational() : "" };
});
const KNOWN = new Set(COUNTRIES.map((c) => c.cc));
export const knownCountry = (cc) => typeof cc === "string" && KNOWN.has(cc.toLowerCase());

// Returns the number in international form (+9779841234567) when it is a real mobile number of that country, otherwise null.
export function normalizePhone(cc, input) {
  if (!knownCountry(cc)) return null;
  const p = parsePhoneNumberFromString(String(input || "").trim(), cc.toUpperCase());
  if (!p || !p.isValid()) return null;
  if (p.countryCallingCode !== getCountryCallingCode(cc.toUpperCase())) return null;      // a number from another country's code is not accepted
  const type = p.getType();
  if (type && type !== "MOBILE" && type !== "FIXED_LINE_OR_MOBILE") return null;      // mobile numbers only (the code and calls go to a mobile)
  return p.number;
}
