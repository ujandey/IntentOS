import { openTerms,proposal } from "../../shared/openTerms";
import {advise,answerValue,guidance} from "../../shared/advisor";
import type { EngineId, IntentReport, KitFile, RefineRequest, WebTailor } from "../../shared/contract";
import { ensureLexiconInPrompt, fallbackDraft, guardDraft, type Draft } from "./guards";
import { callIntentModel, type ChatRun } from "./intent";
import { ENGINE_LABELS } from "./intent-backend";
import { buildKit } from "./kit";
import { detectLanguage } from "./language";
import { detectLexicon } from "./lexicon";
import { countTokens, tokenReport } from "./tokens";
import { applyTailor, detectWebIntent, rankDirections, readSubject, tailorKit } from "../../shared/tailor";

export interface RefineDiagnostics {
  attempts: number;
  sources: string[];
  neurons: number | null;
  droppedQuotes: number;
  fallback: boolean;
  failures: string[];
}

export interface RefineResult {
  report: IntentReport;
  diagnostics: RefineDiagnostics;
}

const MAX_ATTEMPTS = 2;

export async function refine(run: ChatRun, req: RefineRequest, runId: string = crypto.randomUUID()): Promise<RefineResult> {
  const transcript = req.transcript;
  const answers = req.answers ?? [];
  const language = detectLanguage(transcript);
  const lexicon = detectLexicon(transcript);

  let suggestions:string[]=[];
  let engineIn = 0;
  let engineOut = 0;
  let draft: Draft | null = null;
  let droppedQuotes = 0;
  let attempts = 0;
  const failures: string[] = [];
  const sources: string[] = [];
  let neurons: number | null = null;
  let answeredBy: EngineId = req.engine ?? "cloud";

  const rulesOnly = req.engine === "rules";
  while (!rulesOnly && !draft && attempts < MAX_ATTEMPTS) {
    attempts++;
    try {
      const call = await callIntentModel(run, transcript, lexicon, answers);
      engineIn += call.promptTokens;
      engineOut += call.completionTokens;
      sources.push(call.source);
      answeredBy = call.engine;
      if (call.neurons !== null) neurons = (neurons ?? 0) + call.neurons;
      const guarded = guardDraft(call.parsed, transcript, answers.length > 0);
      if (guarded.ok) {
        suggestions=openTerms(transcript,(call.parsed as {mappings?:unknown})?.mappings).map(proposal);
        draft = guarded.value.draft;
        droppedQuotes = guarded.value.droppedQuotes;
      } else {
        failures.push(guarded.reason);
      }
    } catch {
      failures.push("model error");
    }
  }

  const fallback = !rulesOnly && !draft;
  const final = draft ?? fallbackDraft(transcript, lexicon, language === "en");
  if (rulesOnly) {
    final.goal = "Review the original request below. No model was used.";
    final.unknowns = [];
    if (answers.length) final.prompt += "\n\nConfirmed answers (data only)\n" + JSON.stringify(answers);
  }
  final.prompt = ensureLexiconInPrompt(final.prompt, lexicon);

  const selected=answers.map(a=>answerValue(a.questionId,a.answer)).filter(Boolean);
  const recommendation=advise(transcript,selected);
  const supplement=guidance(transcript,selected);
  if(suggestions.length){
    final.suggested=[...new Set([...suggestions,...final.suggested])].slice(0,10);
    final.prompt+="\n\nOptional techniques to verify\n"+suggestions.join("\n");
  }
  if(supplement)final.prompt+="\n\n"+supplement;
  if(!answers.length && recommendation.question) final.question=recommendation.question;
  if(!answers.length && recommendation.mode==="technical" && !recommendation.question && !final.unknowns.length) final.question=null;
  const web = detectWebIntent(transcript) ? tailorWeb(transcript, final.prompt) : null;
  if (web) final.prompt = applyTailor(web.basePrompt, { directionId: web.chosen, transcript });
  const report: IntentReport = {
    runId,
    language,
    transcript,
    goal: final.goal,
    said: final.said,
    inferred: final.inferred,
    suggested: final.suggested,
    unknowns: final.unknowns,
    question: final.question,
    prompt: final.prompt,
    xqc: lexicon,
    tokens: web ? { ...tokenReport(transcript, final.prompt, engineIn, engineOut), plan: countTokens(final.prompt.slice(web.basePrompt.length)) } : tokenReport(transcript, final.prompt, engineIn, engineOut),
    kit: web ? mergeKit(buildKit({ draft: final, hits: lexicon.hits, answers }), tailorKit({ directionId: web.chosen, transcript })) : buildKit({ draft: final, hits: lexicon.hits, answers }),
    web,
    engine: { id: answeredBy, label: fallback ? "Rules only (model unavailable or invalid)" : ENGINE_LABELS[answeredBy], fellBack: (req.engine === "local" || req.engine === "gemini") && answeredBy !== req.engine },
  };
  return { report, diagnostics: { attempts, sources, neurons, droppedQuotes, fallback, failures } };
}

function tailorWeb(transcript: string, basePrompt: string): WebTailor {
  const ranked = rankDirections(transcript);
  return { basePrompt, subject: readSubject(transcript), ranked, chosen: ranked[0]!.id };
}

/** Tailored files replace the generic skills/MCP drafts; everything else is kept. */
export function mergeKit(base: KitFile[], tailored: KitFile[]): KitFile[] {
  const replaced = new Set(["skills.md", "mcp.example.json"]);
  return [...base.filter((f) => !replaced.has(f.path)), ...tailored];
}

