import { openTerms, proposal } from "../../../../shared/openTerms";
import { retrieveLocal } from "../../../../shared/retrievalLocal";
import { advise } from "../../../../shared/advisor";
import { BriefSchema, type Brief, type Constraint, type Domain } from "@intentos/contracts";
import { COLOUR_WORDS } from "../shared/color";
import type { ModelAttempt } from "../shared/project";
import { domainScores, manualFacts, type ManualFacts, type OutsideKind } from "./manual";
import type { ChatClient, ChatMessage } from "./ollama";
import { normalizeInput, words } from "./text";
import { BRIEF_WIRE_JSON_SCHEMA, parseWire, TRANSLATOR_INSTRUCTION, type BriefWire } from "./wire";

export interface InterpretOptions {
  id: string;
  revision: number;
  client: ChatClient | null;
  model: string | null;
  digest: string | null;
  signal: AbortSignal;
  onAttempt?: (a: ModelAttempt) => void;
}

export interface InterpretResult {
  brief: Brief;
  kind: OutsideKind | null;
  attempts: ModelAttempt[];
  notes: string[];
}

function evidenced(raw: string, text: string): boolean {
  const r = raw.toLowerCase();
  const keys = text
    .toLowerCase()
    .replace(/^(no|avoid|without|not)\s+/, "")
    .match(/[\p{L}\p{N}₹]{3,}/gu);
  return !!keys && keys.some((k) => r.includes(k));
}

function canonicalAvoid(t: string): string {
  const s = t.trim().replace(/[.!]+$/, "");
  const body = s.replace(/^(no|avoid|without|don'?t use|not)\s+/i, "");
  const colour = COLOUR_WORDS[body.toLowerCase().split(/\s+/)[0] ?? ""];
  if (colour && body.split(/\s+/).slice(1).every((w) => /^(colou?rs?|scheme|tones?|shades?|accents?|anything|at|all|please)$/i.test(w))) return `No ${colour}`;
  return `No ${body}`.slice(0, 160);
}

const stems = (t: string) => new Set((t.toLowerCase().match(/[\p{L}\p{N}₹]{4,}/gu) ?? []).filter((w) => !["visitors", "show", "with", "that", "feature", "display", "option", "should", "able"].includes(w)).map((w) => w.slice(0, 5)));
const sameText = (a: string, b: string) => {
  if (a.toLowerCase().includes(b.toLowerCase()) || b.toLowerCase().includes(a.toLowerCase())) return true;
  const x = stems(a);
  return [...stems(b)].some((w) => x.has(w));
};
const NEG_BEFORE = /\b(no|not|never|without|avoid|don'?t|skip|zero)\b/i;
const NEG_AFTER = /^(nahi|nahin|nai|mat|na)$/i;
function negatedInRaw(raw: string, term: string): boolean {
  const tokens = raw.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
  const keys = (term.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).map((k) => k.slice(0, 5));
  const colourFamily = COLOUR_WORDS[term.toLowerCase().split(/\s+/)[0] ?? ""];
  return tokens.some((t, i) => {
    const hit = keys.some((k) => t.startsWith(k)) || (colourFamily !== undefined && COLOUR_WORDS[t] === colourFamily);
    if (!hit) return false;
    const before = tokens.slice(Math.max(0, i - 2), i).join(" ");
    const after = tokens.slice(i + 1, i + 3).filter((w) => w !== "bilkul" && w !== "ekdum");
    return NEG_BEFORE.test(before) || NEG_AFTER.test(after[0] ?? "");
  });
}

const STYLE_ONLY = /^(?:[\s,]*(?:loud|bold|clean|calm|dark|night|minimal|simple|but|and|very|quite|modern|fun|playful|formal|soft)[\s,]*)+$/i;
const tidyTitle = (t: string) => (t === t.toLowerCase() ? t.replace(/(^|\s)(\p{L})/gu, (_, sp: string, ch: string) => sp + ch.toUpperCase()) : t);

export function mergeWire(m: ManualFacts, wire: BriefWire): { brief: Brief; kind: OutsideKind | null; notes: string[] } {
  const raw = m.brief.raw;
  const notes: string[] = [];
  const tokens = words(raw);
  const scores = domainScores(tokens, raw);
  const outsideByModel = wire.deliverable !== "website" && wire.deliverable !== "other" ? (wire.deliverable as OutsideKind) : null;
  const kind = m.kind ?? (outsideByModel && evidenced(raw, outsideByModel) ? outsideByModel : null);
  let domain: Domain = kind ? "content" : wire.siteKind;
  if (!kind && domain !== "content" && scores[domain] === 0) {
    notes.push(`The model said ${domain}, but nothing in your words points to it; kept ${m.brief.domain}.`);
    domain = m.brief.domain;
  }
  if (!kind && domain === "content" && m.brief.domain !== "content") domain = m.brief.domain;

  let title = m.brief.title;
  if (!m.titleStated && wire.title.trim()) title = tidyTitle(wire.title.trim()).slice(0, 80);
  if (m.titleStated && wire.title && wire.title.trim() !== m.brief.title) notes.push(`Kept the name "${m.brief.title}" exactly as you wrote it.`);

  const avoid: Constraint[] = [...m.brief.avoid];
  for (const a of wire.avoid) {
    const text = canonicalAvoid(a);
    if (!negatedInRaw(raw, text.replace(/^no\s+/i, ""))) {
      notes.push(`The model suggested avoiding "${text.replace(/^no\s+/i, "")}", but you did not say that, so it was not added.`);
      continue;
    }
    if (avoid.some((x) => x.text.toLowerCase() === text.toLowerCase() || sameText(x.text.slice(3), text.slice(3)))) continue;
    avoid.push({ text, evidence: a.slice(0, 200), confidence: evidenced(raw, a) ? "stated" : "inferred", scope: COLOUR_WORDS[text.slice(3).toLowerCase()] ? "design" : "content" });
  }

  const mustHave: Constraint[] = m.brief.domain === domain ? [...m.brief.mustHave] : manualForDomain(m, domain).mustHave;
  for (const x of wire.mustHave) {
    if (mustHave.some((y) => sameText(y.text, x)) || x.toLowerCase().includes(title.toLowerCase()) || /^(name|title|site|website)\s*:/i.test(x)) continue;
    if (!raw.toLowerCase().includes(x.toLowerCase()) || negatedInRaw(raw,x) || avoid.some((a) => sameText(a.text.replace(/^no\s+/i, ""), x))) continue;
    mustHave.push({ text: x.slice(0, 160), evidence: x.slice(0, 200), confidence: evidenced(raw, x) ? "stated" : "inferred", scope: "content" });
  }
  const constraints: Constraint[] = [...m.brief.constraints];
  for (const m of openTerms(raw,wire.mappings)) {
    constraints.push({text:proposal(m),evidence:m.quote,confidence:"inferred",scope:"platform"});
  }
  for (const st of wire.style) {
    if (negatedInRaw(raw,st)||constraints.some((c) => sameText(c.text, st))) continue;
    constraints.push({ text: st.slice(0, 160), evidence: st.slice(0, 200), confidence: raw.toLowerCase().includes(st.toLowerCase()) ? "stated" : "inferred", scope: "design" });
  }
  const uncertain = [...m.brief.uncertain, ...wire.questions.map((q) => `Open question: ${q}`)];
  const assumptions = [...m.brief.assumptions, ...wire.assumptions];
  const language = m.brief.language === "bn" || m.brief.language === "hi" || m.brief.language === "hinglish" ? m.brief.language : wire.language;

  const brief: Brief = {
    ...m.brief,
    language,
    domain,
    outsideRenderer: kind !== null,
    title,
    audience: (wire.audience.trim() || m.brief.audience).slice(0, 160),
    goal: (evidenced(raw,wire.goal) && !negatedInRaw(raw,wire.goal) && wire.goal.trim().split(/\s+/).length >= 3 && !STYLE_ONLY.test(wire.goal) ? wire.goal.trim() : m.brief.goal).slice(0, 200),
    mustHave: mustHave.slice(0, 16),
    avoid: avoid.slice(0, 16),
    constraints: constraints.slice(0, 16),
    uncertain: uncertain.slice(0, 8),
    assumptions: assumptions.slice(0, 8),
    origin: "qwen",
  };
  const parsed = BriefSchema.safeParse(brief);
  if (!parsed.success) throw new Error(`merged brief invalid: ${parsed.error.issues[0]?.message}`);
  return { brief: parsed.data, kind, notes };
}

function manualForDomain(m: ManualFacts, domain: Domain): Brief {
  if (domain === "shop") return { ...m.brief, mustHave: [{ text: "Let visitors shortlist items", evidence: "a catalogue needs a way to keep picks", confidence: "inferred", scope: "interaction" }] };
  if (domain === "tournament")
    return {
      ...m.brief,
      mustHave: [
        { text: "Show the fixtures", evidence: "tournament request", confidence: "inferred", scope: "content" },
        { text: "Let visitors save a match", evidence: "a fixture list is easier to follow with saved matches", confidence: "inferred", scope: "interaction" },
      ],
    };
  return { ...m.brief, mustHave: [{ text: "Let visitors RSVP", evidence: "a page needs one useful action", confidence: "inferred", scope: "interaction" }] };
}

function attemptFrom(n: number, purpose: ModelAttempt["purpose"], model: string, digest: string | null, startedAt: string): ModelAttempt {
  return { n, purpose, model, digest, startedAt, wallMs: 0, ok: false, error: null, truncated: false, done_reason: null, prompt_eval_count: null, eval_count: null, load_duration: null, total_duration: null, prompt_eval_duration: null, eval_duration: null };
}

export function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason ?? new Error("aborted"));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new Error("aborted"));
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(
      (v) => {
        signal.removeEventListener("abort", onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener("abort", onAbort);
        reject(e);
      },
    );
  });
}

export async function interpret(raw: string, opts: InterpretOptions): Promise<InterpretResult> {
  const m = manualFacts(raw, { id: opts.id, revision: opts.revision });
  const notes: string[] = [];
  if (normalizeInput(raw).truncated) notes.push("Your text was longer than 4000 characters; only the first 4000 were read.");
  if (!opts.client || !opts.model) {
    notes.push("Built from your words on this device without a model (manual mode).");
    return { brief: m.brief, kind: m.kind, attempts: [], notes };
  }
  const attempts: ModelAttempt[] = [];
  const hints = await retrieveLocal(m.brief.raw,4);
  if(opts.signal.aborted)throw Object.assign(new Error("cancelled"),{attempts,aborted:true});
  const messages: ChatMessage[] = [
    { role: "system", content: TRANSLATOR_INSTRUCTION },
    { role: "user", content: JSON.stringify({ request: m.brief.raw, unverifiedReferenceTitles:hints.map(h=>h.name.slice(0,70)), optionalEngineeringSuggestions:advise(m.brief.raw).instructions.slice(0,3) }) },
  ];
  let errors: string[] = [];
  for (let n = 1; n <= 2; n++) {
    const a = attemptFrom(n, n === 1 ? "brief" : "brief-repair", opts.model, opts.digest, new Date().toISOString());
    const t0 = performance.now();
    try {
      const r = await untilAborted(opts.client.chat({ model: opts.model, messages, format: BRIEF_WIRE_JSON_SCHEMA, numPredict: 1280, signal: opts.signal }), opts.signal);
      Object.assign(a, {
        done_reason: r.done_reason,
        prompt_eval_count: r.prompt_eval_count,
        eval_count: r.eval_count,
        load_duration: r.load_duration,
        total_duration: r.total_duration,
        prompt_eval_duration: r.prompt_eval_duration,
        eval_duration: r.eval_duration,
      });
      const parsed = parseWire(r.content, r.done_reason);
      a.wallMs = Math.round(performance.now() - t0);
      if (parsed.ok) {
        const merged = mergeWire(m, parsed.value);
        a.ok = true;
        attempts.push(a);
        opts.onAttempt?.(a);
        return { brief: merged.brief, kind: merged.kind, attempts, notes: [...notes, ...merged.notes] };
      }
      a.truncated = parsed.truncated;
      a.error = parsed.errors.join("; ").slice(0, 400);
      errors = parsed.errors;
      attempts.push(a);
      opts.onAttempt?.(a);
      messages.push({ role: "assistant", content: r.content.slice(0, 4000) });
      messages.push({ role: "user", content: `That JSON was rejected: ${errors.join("; ")}${parsed.truncated ? ". It was cut off; be shorter." : ""}. Return corrected JSON only, matching the schema.` });
    } catch (e) {
      a.wallMs = Math.round(performance.now() - t0);
      const aborted = opts.signal.aborted;
      a.error = aborted ? (opts.signal.reason instanceof Error && opts.signal.reason.name === "TimeoutError" ? "deadline reached" : "cancelled") : (e as Error).message.slice(0, 200);
      attempts.push(a);
      opts.onAttempt?.(a);
      if (aborted) throw Object.assign(new Error(a.error), { attempts, aborted: true });
      break;
    }
  }
  notes.push(`The local model's answer could not be used (${attempts.at(-1)?.error ?? "unknown error"}). Built from your words instead (manual mode).`);
  return { brief: m.brief, kind: m.kind, attempts, notes };
}

