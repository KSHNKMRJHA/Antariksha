// ═══════════════════════════════════════════════════════════════════════════
// Antariksha Studio — languages (claude edition, 2026-12-19)
//
// Screen language and narration language are separate choices.
//   Screen text   locale files packs/i18n/<pack>/<code>.json; a missing key
//                 falls back to English, so a half-finished file still works.
//   Numbers       the browser's Intl (CLDR data) writes units and large-number
//                 words in every language ("13.8 billion years", "138億年",
//                 "13,8 Milliarden Jahre") without translation. Digits stay
//                 Latin so the science reads the same everywhere.
// To add a language: copy packs/i18n/cosmos/en.json to <code>.json, translate
// the values, add a row below, and run `python tools/i18n_check.py`.
// ═══════════════════════════════════════════════════════════════════════════

/** Supported screen languages: native name first (what people look for), English name for search. */
export const LANGUAGES = [
  { code: "en", name: "English", english: "English" },
  { code: "hi", name: "हिन्दी", english: "Hindi" },
  { code: "bn", name: "বাংলা", english: "Bengali" },
  { code: "mr", name: "मराठी", english: "Marathi" },
  { code: "te", name: "తెలుగు", english: "Telugu" },
  { code: "ta", name: "தமிழ்", english: "Tamil" },
  { code: "gu", name: "ગુજરાતી", english: "Gujarati" },
  { code: "kn", name: "ಕನ್ನಡ", english: "Kannada" },
  { code: "ml", name: "മലയാളം", english: "Malayalam" },
  { code: "pa", name: "ਪੰਜਾਬੀ", english: "Punjabi" },
  { code: "ur", name: "اردو", english: "Urdu", dir: "rtl" },
  { code: "zh", name: "中文（简体）", english: "Chinese (Simplified)" },
  { code: "es", name: "Español", english: "Spanish" },
  { code: "ar", name: "العربية", english: "Arabic", dir: "rtl" },
  { code: "fr", name: "Français", english: "French" },
  { code: "pt", name: "Português", english: "Portuguese" },
  { code: "ru", name: "Русский", english: "Russian" },
  { code: "id", name: "Bahasa Indonesia", english: "Indonesian" },
  { code: "de", name: "Deutsch", english: "German" },
  { code: "ja", name: "日本語", english: "Japanese" },
  { code: "ko", name: "한국어", english: "Korean" },
  { code: "tr", name: "Türkçe", english: "Turkish" },
  { code: "vi", name: "Tiếng Việt", english: "Vietnamese" },
  { code: "sw", name: "Kiswahili", english: "Swahili" },
];
const LATIN = new Set(["en", "es", "fr", "pt", "id", "de", "tr", "vi", "sw"]);
const byCode = new Map(LANGUAGES.map((l) => [l.code, l]));

export const hasLanguage = (code) => byCode.has(code);
export const langInfo = (code) => byCode.get(code) || byCode.get("en");
export const isRtl = (code) => langInfo(code).dir === "rtl";
/** Latin-script languages can take letter-spacing and upper-case labels; others must not. */
export const isLatin = (code) => LATIN.has(code);

/** The first of the browser's preferred languages that the studio supports (else English). */
export function systemLanguage() {
  const prefs = typeof navigator !== "undefined" ? navigator.languages || [navigator.language] : [];
  for (const l of prefs) {
    const c = String(l || "").toLowerCase().split("-")[0];
    if (byCode.has(c)) return c;
  }
  return "en";
}

const cache = new Map();
/** Locale file for a pack ("cosmos") and language; resolves to null when there is none. */
export function loadLocale(pack, code) {
  const key = `${pack}/${code}`;
  if (!cache.has(key)) {
    cache.set(key, fetch(`/packs/i18n/${pack}/${code}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  }
  return cache.get(key);
}

const nfCache = new Map();
/** Cached Intl.NumberFormat with Latin digits; falls back to English if the options are refused. */
export function nf(lang, opts = {}) {
  const key = `${lang}|${JSON.stringify(opts)}`;
  if (!nfCache.has(key)) {
    let f;
    try { f = new Intl.NumberFormat(lang, { numberingSystem: "latn", ...opts }); } catch { try { f = new Intl.NumberFormat("en", opts); } catch { f = new Intl.NumberFormat("en"); } }
    nfCache.set(key, f);
  }
  return nfCache.get(key);
}

/** The plural unit word ("years", "Jahre", "年", "سنة"), for "10^40 years"-style values. */
export function unitWord(lang, unit) {
  try {
    return nf(lang, { style: "unit", unit, unitDisplay: "long" }).formatToParts(100)
      .filter((p) => p.type === "unit").map((p) => p.value).join("").trim() || unit;
  } catch { return unit; }
}

/** A number with a unit, e.g. (4.2, "minute") → "4.2 minutes" / "4,2 Minuten". */
export const withUnit = (lang, value, unit, digits = 3) =>
  nf(lang, { style: "unit", unit, unitDisplay: "long", maximumSignificantDigits: digits }).format(value);

// CLDR joins a compact number to its unit without the preposition French, Spanish and Portuguese
// need after million and above ("13,8 milliards ans"), so those three are joined here.
const BIG_JOIN = { fr: " d’années", es: " de años", pt: " de anos" };

/** Counts of a million years and more, in words: 1.38e10 → "13.8 billion years" / "138億年" / "13,8 milliards d’années". */
export function bigYears(lang, years) {
  const base = String(lang).split("-")[0];
  const compact = { notation: "compact", compactDisplay: "long", maximumSignificantDigits: 3 };
  if (BIG_JOIN[base]) return nf(lang, compact).format(years) + BIG_JOIN[base];
  let s;
  try { s = nf(lang, { ...compact, style: "unit", unit: "year", unitDisplay: "long" }).format(years); }
  catch { s = `${nf(lang, compact).format(years)} ${unitWord(lang, "year")}`; }
  return base === "ja" ? s.replace(/\s+(?=年)/u, "") : s;   // Japanese sets no space before 年
}
