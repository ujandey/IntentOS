import { glossary } from "./glossary.generated";
import { model } from "./terms.generated";

type Hit = { name: string; action: string; reason: "named" | "inferred" | "option" };
const stop = new Set(model.stop);
const clean = (s: string) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).join(" ");
const aliases: Record<string, string> = {
  "Global illumination": "gi",
  "Ambient occlusion": "ssao",
  "Level of detail": "lod",
  "Physically based rendering": "pbr",
  "Role-based access control": "rbac",
  "Inverse kinematics": "ik",
  "Parallax scrolling": "parallax",
  "Screen-space reflections": "screen space reflections",
};
const patterns: Record<string, RegExp> = {
  "Global illumination":
    /\b(indirect light|colou?r bleed|bounce[ds]? light)|(?:light|roshni).{0,50}(?:bounce|bounc|tint)|(?:wall|floor).{0,24}(?:tints?|casts? its colou?r)/,
  "Ambient occlusion":
    /\b(?:contact dark|occlusion)|(?:shade|dark|shadow).{0,45}(?:corners?|gaps?|cracks?|meet|touch|creases?|under furniture)|(?:corners?|touch|crevices?|meet|creases?|cracks?).{0,32}(?:dark|shadow|shade)/,
  "Parallax scrolling":
    /(?:hills|trees|background|layers?|foreground|scenery|mountains?|distant).{0,65}(?:lag behind|half (?:the )?speed|slower|more slowly|faster|different (?:speeds|rates)|alag alag speed)|(?:scroll|pan).{0,32}(?:layers?|depth)|peeche.{0,20}dheere/,
  "Scroll snap": /snap.{0,24}(?:panel|section|card)|one (?:screen|section|page) at a time/,
  "Player modeling": /(?:enemy|monster|opponent|boss|enemies|bad guy).{0,55}(?:learn|remember|adapt|predict|study)/,
  Idempotency:
    /(?:duplicate|twice|double|only once).{0,35}(?:order|payment|charge|retry)|(?:pay|order|charg).{0,40}(?:twice|duplicate|only once)/,
  "Offline-first": /without (?:a )?(?:network|connection|internet)|no (?:internet|signal|connectivity)/,
  "Audio ducking": /music.{0,30}(?:softer|quieter|lower).{0,30}(?:narrat|voice|talk|speak|speech)/,
  Debouncing: /(?:search|request).{0,40}(?:typing|keystroke|pause)/,
};
const names = model.terms.map(([n]) => clean(n));
function rank(text: string): Hit[] {
  const words = clean(text)
    .split(" ")
    .filter((w) => w && !stop.has(w));
  const keys = new Set([...words, ...words.slice(1).map((w, i) => words[i] + " " + w)]);
  const scores = new Float64Array(model.terms.length);
  const support = new Map<number, Set<string>>();
  let sq = 0;
  for (const k of keys) {
    if (!Object.hasOwn(model.features, k)) continue;
    const [idf, weights] = model.features[k]!;
    sq += idf * idf;
    for (const [i, w] of weights) {
      scores[i] = scores[i]! + idf * w;
      if (w < 0.28) continue;
      if (!support.has(i)) support.set(i, new Set());
      k.split(" ").forEach((token) => support.get(i)!.add(token));
    }
  }
  const s = clean(text),
    padded = " " + s + " ";
  return model.terms
    .flatMap(([name, action], i) => {
      const named = [names[i], aliases[name]].some((t) => t && padded.includes(" " + t + " "));
      const rule = patterns[name]?.test(s);
      const score = scores[i]! / Math.sqrt(sq || 1);
      if (!named && !rule && ((support.get(i)?.size ?? 0) < 2 || score < 1.3)) return [];
      if (name === "Frame pacing" && !named && !/jank|frame|stutter|fps|hitch|choppy/.test(s)) return [];
      if (name === "Debouncing" && !named && !/search|typing|keystroke|debounce/.test(s)) return [];
      if (name === "Parallax scrolling" && !named && !rule && !/layers?|slower|depth|different (speeds|rates)/.test(s)) return [];
      return [
        { name, action, reason: named ? ("named" as const) : ("inferred" as const), score: score + (named ? 10 : rule ? 5 : 0) },
      ];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(({ score, ...v }) => v);
}
export function terms(raw: string): Hit[] {
  const result = new Map<string, Hit>(),
    excluded = new Set<string>();
  const clauses = raw
    .slice(0, 4000)
    .toLowerCase().replaceAll("’","'").replace(/\b(?:don't|do not|never) (?:double|charge twice|charge .{0,16}twice|submit twice)/g, m=>m.replace(/^(?:don't|do not|never) /,""))
    .split(/[।,.!?;\n]|\b(?:but|however|and then|lekin)\b/)
    .slice(0, 24);
  for (const clause of clauses) {
    const chunks = clause
      .replace(/\bno (signal|internet|connectivity)\b/g, "without internet")
      .replace(/without (?:a )?(network|connection|internet)/g, "offline first")
      .split(/\b(no|avoid|without|don't|do not|never(?! (?:bill|charge|submit))|instead of|remove|disable|not)\b/);
    for (let j = 0; j < chunks.length; j += 2) {
      const s = chunks[j]!;
      const negative =
        (j > 0 && !/^(?:send|fire|issue|make) .*(?:search|request).*(?:typing|keystroke)/.test(s.trim())) ||
        /\b(nahi|nahin|mat karo)\b|नहीं|চাই না|বাদ দিন/.test(s);
      for (const h of rank(s)) {
        if (negative) excluded.add(h.name);
        else result.set(h.name, h);
      }
    }
  }
  const scrolling = /\bscroll(?:ing)?\b/i.test(raw) && /smooth|cool|buttery|depth|layer/i.test(raw);
  if (
    scrolling &&
    !/\b(?:only|just) (?:smooth|smoothly)|\bno depth/i.test(raw) &&
    !/\b(?:no|disable|avoid|without) (?:smooth )?scroll/i.test(raw) &&
    !result.has("Parallax scrolling") &&
    !result.has("Scroll snap")
  ) {
    for (const [name, action] of model.terms.slice(0, 2))
      if (!result.has(name)) result.set(name, { name, action, reason: name === "Parallax scrolling" ? "option" : "inferred" });
  }
  return [...result.values()].filter((h) => !excluded.has(h.name)).slice(0, 5);
}

export type PromptQuestion = { id: string; text: string; options: [string, string, string] };
export const choices: Record<string, PromptQuestion> = {
  purpose: {
    id: "purpose",
    text: "What should the shop do first?",
    options: ["Show products", "Track stock", "Track customer credit"],
  },
  scroll: {
    id: "scroll",
    text: "What should happen as you scroll?",
    options: ["Glide smoothly", "Layers move at different speeds", "Snap to each section"],
  },
  lighting: {
    id: "lighting",
    text: "What looks wrong with the light?",
    options: ["No light bouncing off walls", "Flat corners and gaps", "Missing beams in fog"],
  },
  creative: {
    id: "creative",
    text: "How would you like to work?",
    options: ["Show me alternatives", "Choose a safe first draft", "Keep my technical constraints"],
  },
};
const resolved: Record<string, string[]> = {
  purpose: ["product catalogue", "inventory management", "credit ledger"],
  scroll: ["Smooth scrolling", "Parallax scrolling", "Scroll snap"],
  lighting: ["Global illumination", "Ambient occlusion", "Volumetric lighting"],
  creative: ["compare alternatives", "safe first draft", "keep constraints"],
};
export function answerValue(id: string, label: string) {
  if (!Object.hasOwn(choices, id)) return "";
  const i = id==="purpose" ? [["Show products","सामान दिखाना","পণ্য দেখানো"],["Track stock","स्टॉक का हिसाब","মজুতের হিসাব"],["Track customer credit","उधार का हिसाब","বাকির হিসাব"]].findIndex(g=>g.includes(label)) : choices[id]?.options?.indexOf(label) ?? -1;
  return resolved[id]?.[i] ?? "";
}
export type Assistance = "guided"|"technical"|"collaborative";
export function advise(raw: string, answers: string[] = [], override?:Assistance) {
  const text = raw.slice(0, 4000),
    s = text.toLowerCase();
  const hits = terms(text);
  for (const answer of answers) {
    const row = model.terms.find(([name]) => name === answer);
    if (!row) continue;
    const group = Object.values(resolved).find((g) => g.includes(answer))??[answer];
    for (let i = hits.length - 1; i >= 0; i--) if (group.includes(hits[i]!.name)) hits.splice(i, 1);
    hits.unshift({ name: row[0], action: row[1], reason: "named" });
  }
  for(const id of ["scroll","lighting"])if(answers.includes("skip "+id)){
    for(let i=hits.length-1;i>=0;i--)if(resolved[id]!.includes(hits[i]!.name))hits.splice(i,1);
  }
  const tech = new Set(
    s.match(
      /\b(?:typescript|react|postgresql|redis|prisma|next\.js|webgl|three\.js|api|websocket|zod|sql|schema|fps|shader|rbac|playwright|glsl|pbr|ssao|rapier)\b/g,
    ) ?? [],
  ).size;
  const details = new Set(
    s.match(
      /\b(?:dark|fog|night|rain|cinematic|direction|style|colour|color|reference|lighting|horror|camera|monster|glow|first person|contrast|smooth)\b/g,
    ) ?? [],
  ).size;
  // Posterior mean of an interaction preference proxy. No personal attributes.
  const delegate = /choose for me|you decide|do it for me|khud kar/.test(s) || answers.includes("safe first draft");
  const expert = /skip (?:the )?questions|technical mode/.test(s) || answers.includes("keep constraints");
  const evidence = tech + hits.filter((h) => h.reason === "named").length;
  const posterior = (yes: number, no: number) => (yes + 1) / (yes + no + 2);
  const technical = posterior(evidence, 0);
  const direction = posterior(details + answers.filter((x) => !x.includes("draft")).length, 0);
  const delegation = posterior(delegate ? 6 : 0, expert ? 6 : answers.length);
  const autonomy = technical;
  const mode = override ?? (expert
    ? "technical"
    : delegate
      ? "guided"
      : autonomy >= 0.75
        ? "technical"
        : direction >= 0.75 || hits.length || answers.includes("compare alternatives")
          ? "collaborative"
          : "guided");
  const shop = /\b(?:duka+ndaar|duka+n|kirana|shopkeeper|shop|store)\b|दुकान|দোকান/.test(s);
  const scores: [string, number][] = [];
  // Expected utility proxy: impact * entropy over unresolved alternatives minus interaction cost.
  const add = (id: string, impact: number, p: number[]) => {
    if (answers.includes('skip '+id)||resolved[id]!.some((a) => answers.includes(a))) return;
    const h = -p.reduce((v, x) => v + x * Math.log2(x), 0);
    scores.push([id, impact * h - (mode === "technical" ? 1.2 : 0.45) * (0.5 + delegation)]);
  };
  if (
    shop &&
    !/stock|invoice|catalog|shortlist|orders?|billing|udhaar|inventory|products?|items?|menu|credit|under|price|filter|माल|उधार|স্টক|বাকি|পণ্য|বিল/.test(s)
  )
    add("purpose", 4, [0.4, 0.3, 0.3]);
  if (hits.some((h) => h.reason === "option")) add("scroll", 2, [0.5, 0.35, 0.15]);
  if (/lighting|lights look|roshni/.test(s) && !hits.some((h) => resolved.lighting!.includes(h.name)))
    add("lighting", 2, [0.4, 0.4, 0.2]);
  if (mode === "collaborative" && details >= 3 && !answers.length) add("creative", 0.6, [0.4, 0.3, 0.3]);
  const best = scores.sort((a, b) => b[1] - a[1])[0];
  let question = best && best[1] > 0 ? choices[best[0]] : undefined;
  if (question?.id === "purpose" && /mujhe|dukaan|dukan|chahiye/.test(s))
    question = { ...question, text: "Sabse pehle dukaan ke liye kya chahiye?" };
  if(question?.id==="purpose" && /दुकान/.test(s))question={...question,text:"दुकान के लिए पहले क्या चाहिए?",options:["सामान दिखाना","स्टॉक का हिसाब","उधार का हिसाब"]};
  if(question?.id==="purpose" && /দোকান/.test(s))question={...question,text:"দোকানের জন্য আগে কী দরকার?",options:["পণ্য দেখানো","মজুতের হিসাব","বাকির হিসাব"]};
  const explicit = new Set<string>();
  const w = clean(s).split(" ");
  for (let i = 0; i < w.length && explicit.size < 3; i++)
    for (let n = 5; n >= 2; n--) {
      if (i + n > w.length) continue;
      const key = w.slice(i, i + n).join(" ");
      if (
        !Object.hasOwn(glossary, key) ||
        names.includes(key) ||
        key.includes("parallax") ||
        /\b(no|not|avoid|without|remove|disable|never)\b/.test(w.slice(Math.max(0, i - 4), i).join(" "))
      )
        continue;
      explicit.add(glossary[key]!);
      i += n - 1;
      break;
    }
  const instructions = hits.map(
    (h) => h.name + (h.reason === "option" ? " (optional, confirm depth first)" : "") + " — " + h.action,
  );
  if (explicit.size) instructions.push("Glossary terms in the request (check their scope): " + [...explicit].join(", "));
  if (answers.length) instructions.push("Chosen direction — " + answers.join(", "));
  return {
    hits,
    question,
    mode,
    instructions,
    explicit: [...explicit],
    signals: { technical, direction, delegation },
    questionUtility: best?.[1] ?? 0,
  };
}
export function shield(text: string) {
  const s = text.toLowerCase();
  const rules: string[] = [];
  if (/दुकान|দোকান|shop|duka+n|checkout|payment|inventory|credit ledger|\borders?\b|cart|stock|billing|udhaar|storefront/.test(s))
    rules.push(
      "Commerce: server-owned prices, positive bounded quantities, atomic stock changes, scoped ownership and idempotent orders. Verify signed payment events before fulfillment.",
    );
  if (/login|otp|auth|password|account|admin|credit ledger|inventory/.test(s))
    rules.push(
      "Identity: deny by default, authorize each object server-side, use managed authentication, expire single-use codes, enforce atomic attempt limits and protect sessions.",
    );
  if (/database|postgres|sql|backend|\bapi\b|login|payment|inventory|credit ledger/.test(s))
    rules.push(
      "Backend: validate schemas on the server, parameterize queries, isolate tenant data, cap work per identity and use managed edge traffic protection.",
    );
  if (/uploads?|file sharing/.test(s))
    rules.push("Uploads: allowlisted types, verify decoded size, isolate storage and never execute uploaded files.");
  return rules;
}
export function guidance(text: string, answers: string[] = []) {
  const a = advise(text, answers),
    rules = shield([text, ...answers].join(" "));
  return [
    ...(a.instructions.length
      ? ["Technical interpretation (suggestions, preserve all explicit constraints)", ...a.instructions]
      : []),
    ...(rules.length ? ["Required before backend deployment (unverified)", ...rules] : []),
  ].join("\n");
}

export function decisions(b: { constraints: readonly { text: string }[] }) {
  const allowed = new Set([...Object.values(resolved).flat(),...Object.keys(resolved).map(id=>"skip "+id),"billing"]);
  return b.constraints
    .filter((c) => c.text.startsWith("Choice ["))
    .map((c) => c.text.split("] ")[1] ?? "")
    .filter((s) => allowed.has(s));
}

export function requiresBackend(s: string) {
  return /\b(checkout|payments?|login|otp|admin dashboard|process orders|accept orders|inventory management|credit ledger|sign in|authentication|pay online)\b/i.test(
    s,
  );
}
export function unsupportedTask(s: string): "app" | null {
  if(/उधार|মজুত|বাকির|স্টক|बिलिंग|বিলিং/.test(s))return "app";
  return /\b(inventory|manage stock|track stock|udhaar|credit ledger|stock management|billing|invoice|3d (?:product|animations?|viewer|showcase)|payment processing|checkout|online orders)\b/i.test(
    s,
  )
    ? "app"
    : null;
}

