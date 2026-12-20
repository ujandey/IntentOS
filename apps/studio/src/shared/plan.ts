import { decisions } from "../../../../shared/advisor";
import type { Brief, CapabilityRequest } from "@intentos/contracts";
import type { Plan } from "./project";

const base = (brief: Brief): { title: string; items: string[] } => ({
  title: "Requirements",
  items: [brief.goal, ...brief.mustHave.map((m) => m.text), ...brief.avoid.map((a) => a.text), ...brief.constraints.filter(c=>!c.text.startsWith("Consider ")).map((c) => c.text)].filter(Boolean).slice(0, 12),
});

export function planFor(brief: Brief, kind: string): Plan {
  const req = base(brief);
  const sections: Plan["sections"] = [req];
  const missing: string[] = [];
  if(kind==="app"&&/माल|মজুত|স্টক|inventory|manage stock|track stock|stock management/i.test(brief.raw))kind="inventory";
  if(kind==="app"&&/उधार|বাকির|credit ledger|udhaar/i.test(brief.raw))kind="ledger";
  if(kind==="inventory"||kind==="ledger"){
    sections.push({title:"Workflow",items:kind==="inventory"?["Record deliveries and sales by item.","Reconcile the remaining stock after every sale."]:["Record credit and repayments per customer.","Show outstanding balances only to the owner."]});
    missing.push("A private backend with access controls is required. Use sample records until verified.");
  } else if(kind==="billing"||kind==="app"&&/billing|invoice|बिलिंग|বিলিং/i.test(brief.raw)){
    sections.push({title:"Billing",items:["Review line items and totals before issuing an invoice.","Store each issued invoice once and keep a correction history."]});
    missing.push("Confirm currency, taxes and invoice fields. Private storage required.");
  } else if(kind==="app"&&/portfolio/i.test(brief.raw)){
    sections.push({title:"Selected work",items:["Lead with the strongest project and its result.","Provide an accessible gallery with captions and a contact method."]});
    missing.push("Supply work samples, credits and a public contact method.");
  } else if(kind==="app"&&/3d/i.test(brief.raw)){
    sections.push({title:"Product viewer",items:["Prepare an optimized 3D asset and a static image fallback.","Support keyboard rotation and reduced motion.","Check load time on a phone."]});
    missing.push("Provide the product model and the right to distribute it.");
  } else if (kind === "video") {
    sections.push({ title: "Scenes (durations are yours to set)", items: ["Opening: who or what this is", "Main: the moment people came for", "Ending: where to find more"] });
    sections.push({ title: "Assets", items: ["Your own clip (not supplied yet)", "Caption text written from your brief"] });
    sections.push({ title: "Checks", items: ["Final duration matches what you asked for", "Captions readable on a 360 px wide phone", "No music or footage you do not have rights to"] });
    missing.push("Supply the video clip to a local editor. Check FFmpeg availability before trimming.");
  } else if (kind === "game" && !/badminton|shuttlecock/i.test(brief.raw)) {
    sections.push({title:"Mechanics",items:[brief.goal,...decisions(brief).map(d=>'Selected behavior — '+d),"Prototype one playable loop and check input response."]});
    missing.push("Choose a target platform and supply the scene and character assets.");
  } else if (kind === "game") {
    sections.push({ title: "Mechanics", items: ["Court with regulation-inspired lines", "Shuttle flight with drag", "Hit timing from pointer or keyboard", "Score and rally reset"] });
    sections.push({ title: "Assets", items: ["Court lines (SVG, generated on this device)", "Hit sound (WAV, generated on this device)"] });
    sections.push({ title: "Checks", items: ["A timed hit returns the shuttle", "A miss scores for the other side", "Reset works during a rally"] });
  } else if (kind === "slides") {
    sections.push({ title: "Outline", items: ["Title", "The problem", "The idea", "Demo", "What you are asking for"] });
    sections.push({ title: "Checks", items: ["Arrow keys move between slides", "Prints one slide per page", "Text readable from the back of the room"] });
  } else {
    sections.push({ title: "Next steps", items: ["List the screens or parts you need", "Collect your own media and copy", "Decide how you will test it with one real person"] });
  }
  return { kind, label: "Plan and files only", sections, missingInputs: missing };
}

export function planAssetRequests(kind: string, idPrefix: string, raw=""): CapabilityRequest[] {
  const mk = (n: string, operation: CapabilityRequest["operation"], outputMime: string, constraints: CapabilityRequest["constraints"] = {}): CapabilityRequest => ({
    id: `${idPrefix}-${n}`,
    operation,
    outputMime,
    constraints,
    inputArtifactIds: [],
    acceptableSubstitutions: [],
    locality: "local_only",
    licenseRequirement: "redistributable",
    budgetInr: 0,
    dependsOn: [],
  });
  if (kind === "game" && /badminton|shuttlecock/i.test(raw)) return [mk("court", "image.court_svg", "image/svg+xml"), mk("hit", "audio.sfx_wav", "audio/wav", { sound: "shuttle_hit" })];
  if (kind === "video" && /whistle/i.test(raw)) return [mk("sting", "audio.sfx_wav", "audio/wav", { sound: "whistle" })];
  if (kind === "slides") return [mk("slides", "slides.html", "text/html")];
  return [];
}

export function slideOutline(brief: Brief, plan: Plan): { title: string; subtitle?: string; slides: { heading: string; points: string[] }[] } {
  const outline = plan.sections.find((s) => s.title === "Outline")?.items ?? ["Title"];
  return {
    title: brief.title.slice(0, 120),
    subtitle: brief.goal.slice(0, 200) || undefined,
    slides: outline.map((h) => ({ heading: h.slice(0, 120), points: h === "The problem" || h === "The idea" ? brief.mustHave.slice(0, 3).map((m) => m.text.slice(0, 240)) : [] })),
  };
}

