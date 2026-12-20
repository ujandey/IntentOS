import type { Language } from "../../shared/contract";

const DEVANAGARI = /[\u0900-\u097F]/gu;
const LATIN = /[A-Za-z]/g;

const ROMAN_HINDI = new Set([
  "hai", "hain", "nahi", "nahin", "kya", "kar", "karo", "karna", "karenge", "karega", "chahiye",
  "bhai", "yaar", "toh", "matlab", "mein", "mujhe", "hum", "humko", "liye", "ke", "ki", "ka",
  "woh", "wo", "yeh", "ye", "haan", "bas", "aur", "lekin", "kuch", "sab", "ek", "gaya", "gayi",
  "tha", "thi", "the", "jab", "hona", "banani", "banana", "banao", "de", "do", "dena", "shayad",
  "wala", "wali", "abhi", "kaise", "kyun", "accha", "acha", "theek", "pichli", "baar", "saath",
]);
const AMBIGUOUS = new Set(["the", "do", "de", "ke", "ki", "ka", "ye", "wo", "hum", "ek", "kar", "bas"]);

export function detectLanguage(text: string): Language {
  const deva = text.match(DEVANAGARI)?.length ?? 0;
  const latin = text.match(LATIN)?.length ?? 0;
  if (deva + latin === 0) return "en";
  const devaShare = deva / (deva + latin);
  if (devaShare > 0.8) return "hi";
  if (devaShare > 0.05) return "hinglish";

  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  let strong = 0;
  let weak = 0;
  for (const w of words) {
    if (!ROMAN_HINDI.has(w)) continue;
    if (AMBIGUOUS.has(w)) weak++;
    else strong++;
  }
  if (strong >= 2 && (strong + weak) / words.length >= 0.08) return "hinglish";
  return "en";
}

export function containsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/u.test(text);
}

export function looksRomanHindi(text: string): boolean {
  return detectLanguage(text) === "hinglish" && !containsDevanagari(text);
}

