import { advise, answerValue, decisions, type Assistance } from "../../../../shared/advisor";
import type { Brief, Constraint } from "@intentos/contracts";
import type { Question } from "./project";

const FEEL: Record<Brief["domain"], { id: string; label: string; constraint: string }[]> = {
  tournament: [
    { id: "loud", label: "Loud and bold", constraint: "Loud, bold type" },
    { id: "clean", label: "Clean and calm", constraint: "Clean, uncluttered" },
    { id: "night", label: "Dark, for a night event", constraint: "Dark, night look" },
  ],
  shop: [
    { id: "warm", label: "Warm and friendly", constraint: "Calm and soft" },
    { id: "bold", label: "Bold and minimal", constraint: "Loud, bold type" },
    { id: "night", label: "Dark and moody", constraint: "Dark, night look" },
  ],
  content: [
    { id: "formal", label: "Formal and clear", constraint: "Formal tone" },
    { id: "playful", label: "Playful", constraint: "Playful" },
    { id: "calm", label: "Calm and soft", constraint: "Calm and soft" },
  ],
};

const STYLE_LABELS = ["Dark, night look", "Loud, bold type", "Clean, uncluttered", "Calm and soft", "Formal tone", "Playful"];

export function questionsFor(brief: Brief, mode?: Assistance): Question[] {
  const rec=advise(brief.raw,decisions(brief),mode);
  const q=rec.question;
  if(q)return [{id:q.id,text:q.text,options:[...q.options.map((label,i)=>({id:String(i),label})),...(q.id==="purpose"?[{id:"3",label:brief.language==="bn"?"বিল তৈরি":brief.language==="hi"?"बिल बनाना":"Billing"}]:[]),{id:"skip",label:brief.language==="bn"?"অন্য কিছু":brief.language==="hi"?"कुछ और":"None of these"}],defaultId:"0",answer:null,answeredBy:null}];
  if (brief.outsideRenderer || rec.mode==="technical" || (!mode && rec.signals.delegation>.8)) return [];
  const qs: Question[] = [];
  if (!brief.constraints.some((c) => STYLE_LABELS.includes(c.text))) {
    const opts = FEEL[brief.domain];
    qs.push({ id: "feel", text: "How should it feel?", options: opts.map((o) => ({ id: o.id, label: o.label })), defaultId: opts[0]!.id, answer: null, answeredBy: null });
  }
  if (!brief.constraints.some((c) => c.scope === "platform")) {
    qs.push({
      id: "device",
      text: "Where will people open it?",
      options: [
        { id: "phone", label: "Mostly on phones" },
        { id: "both", label: "Phones and laptops" },
      ],
      defaultId: "both",
      answer: null,
      answeredBy: null,
    });
  }
  return qs.slice(0, 2);
}

export function applyAnswer(brief: Brief, q: Question, optionId: string, by: "user" | "default"): Brief {
  const out = structuredClone(brief);
  const evidence = by === "user" ? `You chose "${q.options.find((o) => o.id === optionId)?.label ?? optionId}"` : "Chosen for you";
  const confidence: Constraint["confidence"] = by === "user" ? "stated" : "inferred";
  if(q.id==="purpose"&&optionId==="0"&&!out.mustHave.some(m=>m.text.includes("shortlist"))){
    out.mustHave.push({text:"Let visitors shortlist items",scope:"interaction",confidence:"inferred",evidence:"Catalogue default"});
    out.acceptance.push("Shortlist an item and remove it again.");
  }
  const picked=optionId==="skip"?"skip "+q.id:q.id==="purpose"&&optionId==="3"?"billing":answerValue(q.id,q.options.find(o=>o.id===optionId)?.label??"");
  if(picked){
    out.constraints=out.constraints.filter(c=>!c.text.startsWith("Choice ["+q.id+"] "));
    out.constraints.unshift({text:"Choice ["+q.id+"] "+picked,evidence,confidence,scope:"content"});
  }
  if (q.id === "feel") {
    const label = FEEL[brief.domain].find((o) => o.id === optionId)?.constraint;
    out.constraints = out.constraints.filter((c) => !(STYLE_LABELS.includes(c.text) && (c.evidence.startsWith("You chose") || c.evidence === "Chosen for you")));
    if (label && !out.constraints.some((c) => c.text === label)) out.constraints.push({ text: label, evidence, confidence, scope: "design" });
  }
  if (q.id === "device") {
    out.constraints = out.constraints.filter((c) => c.text !== "Easy to use on a phone");
    out.constraints.push({ text: "Easy to use on a phone", evidence, confidence, scope: "platform" });
  }
  out.constraints = out.constraints.slice(0, 16);
  out.revision = brief.revision + 1;
  return out;
}

