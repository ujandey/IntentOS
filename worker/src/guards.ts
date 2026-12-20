import type { ClarifyQuestion, Evidence } from "../../shared/contract";
import { containsDevanagari, looksRomanHindi } from "./language";
import type { LexiconResult } from "./lexicon";

export interface Draft {
  goal: string;
  said: Evidence[];
  inferred: Evidence[];
  suggested: string[];
  unknowns: string[];
  question: ClarifyQuestion | null;
  prompt: string;
}

export interface GuardResult {
  draft: Draft;
  droppedQuotes: number;
}

export type GuardOutcome = { ok: true; value: GuardResult } | { ok: false; reason: string };

const MAX_ITEMS = 10;
const MAX_TEXT = 300;
const MAX_OPTION = 60;
const MAX_PROMPT = 4000;
const MIN_QUOTE = 3;

export function normalise(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const EDGE_PUNCT = /^[\s"'“”‘’.,;:!?…-]+|[\s"'“”‘’.,;:!?…-]+$/gu;

export function quoteInTranscript(quote: string, transcript: string): boolean {
  const q = normalise(quote.replace(EDGE_PUNCT, ""));
  if (q.length < MIN_QUOTE) return false;
  return normalise(transcript).includes(q);
}

function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s) return null;
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
}

function strList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of v) {
    const s = str(item, MAX_TEXT);
    if (!s || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.push(s);
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

function evidenceList(v: unknown, transcript: string): { items: Evidence[]; dropped: number } {
  if (!Array.isArray(v)) return { items: [], dropped: 0 };
  const items: Evidence[] = [];
  let dropped = 0;
  for (const raw of v) {
    const text = str((raw as Evidence | null)?.text, MAX_TEXT);
    const quote = typeof (raw as Evidence | null)?.quote === "string" ? (raw as Evidence).quote.trim() : "";
    if (!text) continue;
    if (!quoteInTranscript(quote, transcript)) {
      dropped++;
      continue;
    }
    if (items.length < MAX_ITEMS) items.push({ text, quote: quote.replace(EDGE_PUNCT, "") });
  }
  return { items, dropped };
}

function question(v: unknown): { question: ClarifyQuestion | null; leftover: string | null } {
  if (v == null || typeof v !== "object") return { question: null, leftover: null };
  const q = v as { text?: unknown; options?: unknown };
  const text = str(q.text, MAX_TEXT);
  if (!text) return { question: null, leftover: null };
  const options = Array.isArray(q.options) ? q.options.map((o) => str(o, MAX_OPTION)).filter((o): o is string => !!o) : [];
  const unique = [...new Set(options)];
  if (unique.length !== 3) return { question: null, leftover: text };
  return { question: { id: "q1", text, options: [unique[0]!, unique[1]!, unique[2]!] }, leftover: null };
}

export function isEnglishEnough(text: string): boolean {
  return !containsDevanagari(text) && !looksRomanHindi(text);
}

export function guardDraft(raw: unknown, transcript: string, hasAnswers: boolean): GuardOutcome {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "not an object" };
  const r = raw as Record<string, unknown>;
  const goal = str(r.goal, MAX_TEXT);
  if (!goal) return { ok: false, reason: "missing goal" };
  const prompt = typeof r.prompt === "string" ? r.prompt.trim().slice(0, MAX_PROMPT) : "";
  if (!prompt) return { ok: false, reason: "missing prompt" };
  if (!isEnglishEnough(prompt)) return { ok: false, reason: "prompt is not English" };

  const said = evidenceList(r.said, transcript);
  const inferred = evidenceList(r.inferred, transcript);
  const unknowns = strList(r.unknowns);
  const q = hasAnswers ? { question: null, leftover: null } : question(r.question);
  if (q.leftover && !unknowns.includes(q.leftover)) unknowns.push(q.leftover);

  return {
    ok: true,
    value: {
      draft: {
        goal,
        said: said.items,
        inferred: inferred.items,
        suggested: strList(r.suggested),
        unknowns: unknowns.slice(0, MAX_ITEMS),
        question: q.question,
        prompt,
      },
      droppedQuotes: said.dropped + inferred.dropped,
    },
  };
}

const LEXICON_CUES: Record<string, RegExp> = {
  swarm: /parallel|subagent|sub-agent/i,
  zerg: /parallel/i,
  git_thing: /\bgit\b/i,
  not_sam_altman: /yourself|autonomous|without asking the user|do not ask the user|don't ask the user/i,
  optimus_prime: /highest quality|quality bar|not a minimal/i,
  gauntlet_loop: /iterat|verify|reference/i,
  maximum_tokens: /no effort cap|until the acceptance|keep going/i,
};

export function ensureLexiconInPrompt(prompt: string, lexicon: LexiconResult): string {
  const missing = lexicon.hits.filter((h) => !(LEXICON_CUES[h.id]?.test(prompt) ?? false));
  if (missing.length === 0) return prompt;
  return `${prompt}\n\nWorking style:\n${missing.map((h) => `- ${h.meaning}.`).join("\n")}`;
}

export const FALLBACK_NOTE =
  "The intent model did not return valid output after a retry, so this report was built without it. The goal, requirements and clarifying question were not extracted.";

export function fallbackDraft(transcript: string, lexicon: LexiconResult, englishTranscript: boolean): Draft {
  const lines = ["Carry out the user's request below."];
  if (lexicon.hits.length > 0) {
    lines.push("", "Working style:", ...lexicon.hits.map((h) => `- ${h.meaning}.`));
  }
  lines.push(
    "",
    englishTranscript ? "User's request, verbatim:" : "User's request, verbatim (not in English; translate it before acting):",
    transcript.trim(),
    "",
    "Before writing code, restate the goal and list anything that is unclear.",
  );
  return {
    goal: "Not extracted (intent model unavailable).",
    said: [],
    inferred: [],
    suggested: [],
    unknowns: [FALLBACK_NOTE],
    question: null,
    prompt: lines.join("\n"),
  };
}

