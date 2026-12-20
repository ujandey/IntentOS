import { createHash } from "node:crypto";
import { buildContext, TOKEN_ESTIMATE_LABEL } from "./deps";
import type { Broker, SkillSelection } from "@intentos/contracts";
import type { RunEvent } from "../shared/api";
import type { Project } from "../shared/project";
import { TRANSLATOR_INSTRUCTION } from "../intent/wire";

export const CONTEXT_BUDGET_TOKENS = 4096;
export const SKILL_BUDGET_TOKENS = 2000;

export interface SkillSource {
  manifests: readonly { id: string; description: string; estimatedTokens: number }[];
  body(id: string): Promise<string | null>;
}

export interface SkillTag {
  tag: string;
  why: string;
}

const TRIGGER_WORDS = ["loud", "clean", "formal", "night", "calm", "vibe", "phone", "mobile", "keyboard", "download", "share", "ruined", "broke", "wrong", "options", "choices", "picture", "sound", "icon", "court"];

export function skillTags(p: Project): SkillTag[] {
  const out: SkillTag[] = [{ tag: "export", why: "The next step for any site is a download and handoff." }];
  const add = (tag: string, why: string) => !out.some((t) => t.tag === tag) && out.push({ tag, why });
  add("accessibility", "Every site is checked for keyboard use and contrast.");
  if (!p.spec && p.directions.length) add("compare", "You are still choosing between directions.");
  if (p.brief?.avoid.some((a) => /^no (red|orange|yellow|green|teal|blue|purple|pink)$/i.test(a.text))) add("exclusions", `You asked for ${p.brief.avoid.map((a) => a.text.toLowerCase()).join(", ")}.`);
  const failing = p.checks.filter((c) => c.status === "fail");
  if (failing.length) add("fix", `${failing.length} check${failing.length === 1 ? "" : "s"} fail: ${failing.map((c) => c.id).slice(0, 3).join(", ")}.`);
  if (p.assets.length) add("assets", `${p.assets.length} generated file${p.assets.length === 1 ? "" : "s"} go into the export.`);
  const words = new Set((p.brief?.raw ?? p.raw).toLowerCase().match(/[a-z]+/g) ?? []);
  for (const w of TRIGGER_WORDS) if (words.has(w)) add(w, `You wrote "${w}".`);
  return out;
}

export async function editContext(broker:Broker,skills:SkillSource|undefined,p:Project){
  const selection=selectProjectSkills(broker,p);
  const chunks:string[]=[];
  const seen=new Set<string>();
  for(const {id} of [...selection.mandatory,...selection.optional]){
    const body=await skills?.body(id).catch(()=>null);
    if(!body||seen.has(body))continue;
    seen.add(body);
    const excerpt=body.replace(/^---[\s\S]*?---/,"").trim().slice(0,360);
    if(chunks.join("").length+excerpt.length+id.length>1400)break;
    chunks.push(id+" "+excerpt);
  }
  return chunks;
}

export function selectProjectSkills(broker: Broker, p: Project): SkillSelection {
  return broker.selectSkills({ domain: p.spec?.domain ?? p.brief?.domain ?? "content", tags: skillTags(p).map((t) => t.tag), budgetTokens: SKILL_BUDGET_TOKENS });
}

function latestChange(p: Project): string {
  const e = p.history.past.at(-1);
  const locks = p.briefLocks.length ? ` Locked by you: ${p.briefLocks.join(", ")}.` : "";
  if (!e) return `Brief "${p.brief?.title ?? p.name}". Goal: ${p.goal?.text ?? p.brief?.goal ?? "not set"}.${locks}`;
  const changes = e.changes.slice(0, 8).map((c) => `${c.path}: ${JSON.stringify(c.before)} -> ${JSON.stringify(c.after)}`).join("; ");
  return `Latest change "${e.label}" (${e.source}): ${changes}.${locks}`;
}

export async function contextInspector(p: Project, broker: Broker, skills: SkillSource | null, events: RunEvent[]) {
  const selection = selectProjectSkills(broker, p);
  const loadedIds = [...selection.mandatory.map((m) => m.id), ...selection.optional.map((o) => o.id)];
  const available = skills ? skills.manifests.map((m) => ({ id: m.id, description: m.description, estimatedTokens: m.estimatedTokens })) : [...loadedIds, ...selection.rejected.map((r) => r.id)].filter((id) => id !== "budget").map((id) => ({ id, description: "", estimatedTokens: 0 }));
  const stable = [{ id: "instructions", text: TRANSLATOR_INSTRUCTION }];
  for (const id of loadedIds) {
    const body = skills ? await skills.body(id).catch(() => null) : null;
    stable.push({ id: `skill:${id}`, text: body ?? available.find((a) => a.id === id)?.description ?? id });
  }
  const observations: { id: string; kind: "error" | "success" | "log"; text: string; at: number }[] = [];
  let t = 0;
  for (const a of p.ledger.attempts) observations.push({ id: `model-${a.purpose}-${a.n}-${t}`, kind: a.ok ? "success" : "error", text: JSON.stringify(a, null, 2), at: t++ });
  for (const r of p.ledger.receipts) observations.push({ id: `receipt-${r.requestId}-${t}`, kind: r.outcome === "ok" ? "success" : "error", text: JSON.stringify(r, null, 2), at: t++ });
  const failing = p.checks.filter((c) => c.status === "fail");
  if (p.checks.length) {
    observations.push({ id: "checks-passed", kind: "success", text: p.checks.filter((c) => c.status !== "fail").map((c) => `${c.status} ${c.id}: ${c.detail}`).join("\n"), at: t++ });
    if (failing.length) observations.push({ id: "checks-failing", kind: "error", text: failing.map((c) => `FAIL ${c.id}: ${c.label}. ${c.detail}`).join("\n"), at: t++ });
  }
  const log = events.map((e) => `${e.at} ${e.phase} ${e.outcome} ${e.message}`).join("\n");
  if (log) observations.push({ id: "run-log", kind: "log", text: log, at: t++ });

  const built = buildContext({ stable, observations, userDelta: latestChange(p), budgetTokens: CONTEXT_BUDGET_TOKENS });
  const ins = built.inspector;
  let retrieval = null;
  if (ins.retrievalExample) {
    const text = built.store.get(ins.retrievalExample.handle) ?? "";
    const digest = createHash("sha256").update(text).digest("hex");
    retrieval = {
      handle: ins.retrievalExample.handle,
      bytes: ins.retrievalExample.bytes,
      retrievedBytes: new TextEncoder().encode(text).byteLength,
      digestMatches: ins.retrievalExample.handle === `obs:sha256:${digest.slice(0, 16)}`,
      excerpt: text.slice(0, 600),
    };
  }
  const lastMeasured = [...p.ledger.attempts].reverse().find((a) => a.prompt_eval_count !== null);
  return {
    projectVersion: p.version,
    skills: {
      tags: skillTags(p),
      loaded: [...selection.mandatory.map((m) => ({ id: m.id, reason: m.reason, mandatory: true, estimatedTokens: available.find((a) => a.id === m.id)?.estimatedTokens ?? null })), ...selection.optional.map((o) => ({ id: o.id, reason: o.reason, mandatory: false, estimatedTokens: o.estimatedTokens }))],
      notLoaded: selection.rejected,
      available,
      estimatedTokens: selection.estimatedTokens,
      budgetTokens: selection.budgetTokens,
    },
    sections: { loaded: ins.loaded, available: ins.available },
    rawBytes: ins.rawBytes,
    suppliedBytes: ins.suppliedBytes,
    estimatedTokens: { value: ins.estimatedTokens.value, label: TOKEN_ESTIMATE_LABEL },
    budgetTokens: ins.budgetTokens,
    overBudget: ins.overBudget,
    handles: ins.handles,
    retrieval,
    measured: lastMeasured
      ? { promptTokens: lastMeasured.prompt_eval_count, model: lastMeasured.model, label: "Counted by Ollama for the last model call, separate from the estimate above" }
      : { promptTokens: null, model: null, label: "No model call has been counted for this project, so there is no measured token count" },
    note: "This is the context IntentOS would supply for the next model step on this project. Showing a smaller payload does not prove a lower bill.",
  };
}

export type ContextView = Awaited<ReturnType<typeof contextInspector>>;

