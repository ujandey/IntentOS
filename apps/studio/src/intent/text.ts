export const MAX_INPUT = 4000;

const FILLERS = /\b(?:um+|uh+|erm+|hmm+|you know|i mean)\b[,.]?\s*/gi;

export function normalizeInput(raw: string): { text: string; truncated: boolean } {
  let t = raw.normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  t = t.replace(FILLERS, "").replace(/\s+/g, " ").trim();
  const truncated = t.length > MAX_INPUT;
  if (truncated) t = t.slice(0, MAX_INPUT);
  return { text: t, truncated };
}

export function words(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}₹']+/gu) ?? [];
}

export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2: number[] = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    for (let j = 0; j <= b.length; j++) prev2[j] = prev[j]!;
    prev = cur;
    if (rowMin > max) return max + 1;
  }
  return prev[b.length]!;
}

const REAL_WORDS = new Set([
  "january", "february", "march", "april", "june", "july", "august", "september", "october", "november", "december",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "watch", "catch", "batch", "patch", "latch", "much", "such", "mother", "matter", "shape", "shot", "short", "start", "store",
]);

export function fuzzyHas(tokens: string[], keyword: string): boolean {
  if (keyword.includes(" ")) return tokens.join(" ").includes(keyword);
  const tol = keyword.length >= 9 ? 2 : keyword.length >= 5 ? 1 : 0;
  return tokens.some((t) => t === keyword || (tol > 0 && t.length >= 4 && !REAL_WORDS.has(t) && t[0] === keyword[0] && editDistance(t, keyword, tol) <= tol));
}

export function countHits(tokens: string[], keywords: readonly string[]): number {
  return keywords.reduce((n, k) => n + (fuzzyHas(tokens, k) ? 1 : 0), 0);
}

export function titleCase(s: string): string {
  return s.replace(/\p{L}[\p{L}']*/gu, (w) => (w.length <= 2 && w !== w.toUpperCase() ? w : w[0]!.toUpperCase() + w.slice(1)));
}

export function slugId(s: string, fallback: string): string {
  const v = s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return /^[a-z0-9]/.test(v) ? v : fallback;
}

