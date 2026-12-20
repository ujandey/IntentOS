import type { SiteSpec } from "@intentos/contracts";
import { NUDGES } from "./controls";
import { GROUP_LABEL, type EditOp, type FieldGroup } from "./edit";
import { groupUndoOps, recentGroups, type HistoryEntry } from "./project";

export type CorrectionResult =
  | { kind: "apply"; label: string; ops: EditOp[]; source: "correction" | "control" }
  | { kind: "choose"; question: string; options: { label: string; ops: EditOp[] }[] }
  | { kind: "none"; message: string };

const GROUP_WORDS: [FieldGroup, RegExp][] = [
  ["spacing", /\b(spacing|space|spaces|gap|gaps|padding|density|dense|cramped|crowded|tight|jagah|roomy|breathing room)\b/i],
  ["typeSize", /\b(heading|headings|headline|titles?\s+size|text size|font size|size|big|bigger|small|smaller|huge|tiny)\b/i],
  ["typeface", /\b(font|fonts|typeface|typography|serif|sans)\b/i],
  ["motion", /\b(motion|animation|animations|animate|moving|movement|bouncy|jumpy)\b/i],
  ["palette", /\b(colou?rs?|palette|accent|rang)\b/i],
  ["layout", /\b(layout|structure|arrangement)\b/i],
  ["corners", /\b(corners?|rounded|radius)\b/i],
  ["contrast", /\b(contrast)\b/i],
  ["action", /\b(button|save|shortlist|star)\b/i],
];

const UNDO = /\b(undo|revert|ruined|ruin|messed|broke|broken|go back|put back|bring back|restore|wapas|pehle jaisa|change back|was better)\b/i;

export function resolveCorrection(text: string, spec: SiteSpec, past: HistoryEntry[]): CorrectionResult {
  const t = text.trim().slice(0, 300);
  if (!t) return { kind: "none", message: "Type what you want changed." };
  const groups = GROUP_WORDS.filter(([, re]) => re.test(t)).map(([g]) => g);
  if (UNDO.test(t)) {
    const targets = groups.length === 1 ? groups : groups.length > 1 ? groups : recentGroups(past, 2);
    const options = targets.map((g) => ({ g, ops: groupUndoOps(past, spec, g) })).filter((o) => o.ops.length > 0);
    if (options.length === 0) return { kind: "none", message: groups.length ? `There is no recent ${GROUP_LABEL[groups[0]!]} change to undo.` : "There is no recent change to undo." };
    if (options.length === 1 && groups.length === 1) return { kind: "apply", label: `Undo ${GROUP_LABEL[options[0]!.g]} only`, ops: options[0]!.ops, source: "correction" };
    return { kind: "choose", question: "Which change should go back?", options: options.map((o) => ({ label: `Undo ${GROUP_LABEL[o.g]} only`, ops: o.ops })) };
  }
  const small = /\b(smaller|less|reduce|shrink|chhota|kam)\b/i.test(t);
  const big = /\b(bigger|larger|more|increase|up|bada|zyada)\b/i.test(t);
  const off = /\b(off|stop|no|remove|without|band)\b/i.test(t);
  if (groups.includes("motion") && off) return { kind: "apply", label: "Motion off", ops: NUDGES.motionOff(), source: "control" };
  if (groups.includes("spacing") && (big || small)) {
    const spacingUp = /\b(more|increase|up|roomy|zyada)\b/i.test(t) || (/\bcramped|crowded|tight\b/i.test(t) && !small);
    return { kind: "apply", label: spacingUp ? "More spacing" : "Less spacing", ops: spacingUp ? NUDGES.spacingUp(spec) : NUDGES.spacingDown(spec), source: "control" };
  }
  if (groups.includes("typeSize") && (big || small)) return { kind: "apply", label: small ? "Headings smaller" : "Headings bigger", ops: small ? NUDGES.headingsSmaller(spec) : NUDGES.headingsBigger(spec), source: "control" };
  return { kind: "none", message: "I could not match that to a control. Use the sliders, or say things like \"headings smaller\", \"more spacing\", \"motion off\" or \"undo the spacing\"." };
}

