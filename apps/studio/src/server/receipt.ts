import type { Receipt } from "@intentos/contracts";
import type { ModelAttempt, Project } from "../shared/project";

export const STEP_STATUSES = ["ok", "cached", "failed", "missing", "cancelled", "skipped"] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export interface ReceiptStep {
  what: string;
  how: string;
  status: StepStatus;
  outcome: Receipt["outcome"];
  wallMs: number;
  remoteRequests: number;
  feeInr: number | null;
  slower: string | null;
  moreExpensive: string | null;
  notes: string[];
}

export interface ModelRun {
  n: number;
  purpose: ModelAttempt["purpose"];
  model: string;
  ok: boolean;
  status: "ok" | "failed" | "cancelled";
  why: string | null;
}

const SLOWER_RATIO = 1.25;
const SLOWER_MIN_MS = 50;

export function stepStatus(r: Receipt): StepStatus {
  if (r.outcome === "cancelled") return "cancelled";
  if (r.outcome === "failed") return "failed";
  if (r.outcome === "skipped") return r.decision.chosen === null && !r.limitations.some((l) => l.startsWith("Skipped because")) ? "missing" : "skipped";
  return r.limitations.some((l) => l.startsWith("Reused cached output")) ? "cached" : "ok";
}

export function modelRunStatus(a: ModelAttempt): ModelRun["status"] {
  if (a.ok) return "ok";
  return a.error === "cancelled" ? "cancelled" : "failed";
}

function compare(r: Receipt, earlier: Receipt[]): { slower: string | null; moreExpensive: string | null } {
  const prev = [...earlier].reverse().find((e) => e.requestId === r.requestId && stepStatus(e) === "ok");
  if (!prev || stepStatus(r) !== "ok") return { slower: null, moreExpensive: null };
  const a = r.usage.wallMs;
  const b = prev.usage.wallMs;
  const slower = a > b * SLOWER_RATIO && a - b >= SLOWER_MIN_MS ? `Took ${a} ms; the previous ${r.requestId} run took ${b} ms.` : null;
  const fa = r.usage.feeInr;
  const fb = prev.usage.feeInr;
  const moreExpensive = fa !== null && fb !== null && fa > fb ? `Cost ₹${fa}; the previous ${r.requestId} run cost ₹${fb}.` : null;
  return { slower, moreExpensive };
}

export function receiptSteps(receipts: Receipt[]): ReceiptStep[] {
  return receipts.map((r, i) => {
    const status = stepStatus(r);
    const { slower, moreExpensive } = compare(r, receipts.slice(0, i));
    const how =
      status === "missing"
        ? `No tool on this device can do this: ${r.decision.explanation}`
        : status === "cached"
          ? `${r.decision.explanation} Reused an earlier result for the same input, so nothing new ran.`
          : r.decision.explanation;
    return { what: r.requestId, how, status, outcome: r.outcome, wallMs: r.usage.wallMs, remoteRequests: r.usage.remoteRequests, feeInr: r.usage.feeInr, slower, moreExpensive, notes: r.limitations.slice(0, 4) };
  });
}

export function buildReceipt(p: Project, sanitized: boolean, now = new Date()) {
  const attempts = p.ledger.attempts;
  const steps = receiptSteps(p.ledger.receipts);
  const reused = (p.ledger.cacheHits ?? []).map((h) => ({ what: h.operation, how: `Kept ${h.file}, made earlier for this project. Nothing new ran.`, status: "cached" as const, at: h.at }));
  const fees = p.ledger.receipts.map((r) => r.usage.feeInr);
  const unknownFee = fees.some((f) => f === null);
  const remote = p.ledger.receipts.filter((r) => r.usage.remoteRequests > 0);
  const modelRuns: ModelRun[] = attempts.map((a) => ({ n: a.n, purpose: a.purpose, model: a.model, ok: a.ok, status: modelRunStatus(a), why: a.ok ? null : (a.error ?? "unknown").slice(0, 160) }));
  const lastBrief = attempts.filter((a) => a.purpose !== "edit").at(-1);
  const count = (s: StepStatus) => steps.filter((x) => x.status === s).length;
  const summary = {
    toolSteps: steps.length,
    ok: count("ok"),
    cached: count("cached") + reused.length,
    failed: count("failed"),
    missing: count("missing"),
    cancelled: count("cancelled") + modelRuns.filter((m) => m.status === "cancelled").length,
    skipped: count("skipped"),
    slower: steps.filter((x) => x.slower).length,
    moreExpensive: steps.filter((x) => x.moreExpensive).length,
    modelAttempts: modelRuns.length,
    modelFailures: modelRuns.filter((m) => m.status === "failed").length,
  };
  const nothingRan = steps.length === 0 && modelRuns.length === 0 && reused.length === 0;
  return {
    project: p.spec?.title ?? p.name,
    generatedAt: now.toISOString(),
    nothingRan,
    note: nothingRan ? "Nothing has run for this project yet: no model calls and no tools." : null,
    summary,
    ran: [
      ...(p.brief
        ? [
            {
              what: "Brief",
              how: p.brief.origin === "qwen" ? `Local model ${lastBrief?.model ?? ""} through Ollama on this device` : p.brief.origin === "user" ? "Your edits" : "Keyword rules on this device (manual mode, no model)",
              status: (lastBrief ? modelRunStatus(lastBrief) : "ok") as StepStatus,
              modelRequests: attempts.filter((a) => a.purpose !== "edit").length,
            },
          ]
        : []),
      ...(p.spec ? [{ what: "Edits", how: "Controls redraw on this device", status: "ok" as StepStatus, modelRequests: attempts.filter((a) => a.purpose === "edit").length }] : []),
      ...steps,
      ...reused,
    ],
    modelRequests: p.ledger.modelRequests,
    inference: {
      complete: attempts.length===p.ledger.modelRequests && attempts.every(a=>a.prompt_eval_count!==null&&a.eval_count!==null),
      recordedCalls: attempts.length,
      repairs: attempts.filter(a=>a.purpose==="brief-repair").length,
      observedInput: attempts.reduce((sum,a)=>sum+(a.prompt_eval_count??0),0),
      observedOutput: attempts.reduce((sum,a)=>sum+(a.eval_count??0),0),
      observedModelMs: attempts.reduce((sum,a)=>sum+a.wallMs,0),
      note:"Only retained model calls with counters contribute tokens. Missing counters and pruned history make totals incomplete. Wall time excludes user review."
    },
    modelAttempts: sanitized ? modelRuns.map((m) => ({ n: m.n, purpose: m.purpose, model: m.model, ok: m.ok, status: m.status })) : attempts.map((a, i) => ({ ...a, status: modelRuns[i]!.status })),
    cost: {
      apiFeesInr: unknownFee ? null : fees.reduce<number>((s, f) => s + (f ?? 0), 0),
      currency: "INR",
      note: unknownFee ? "At least one step has an unknown fee." : remote.length ? "Remote steps ran within free quota or with your consent." : "Everything ran on this device. No API fees.",
    },
    leftDevice: p.ledger.leftDevice.length ? p.ledger.leftDevice : ["Nothing"],
    unknown: [
      ...(p.lastTest ? [] : ["Nobody has tried the main action yet."]),
      "No real visitor has used this site yet.",
      "Browser and screen reader checks run only through npm run test:e2e.",
      ...(p.spec?.content.sample ? ["The content is sample data."] : []),
      ...(summary.missing ? [`${summary.missing} step${summary.missing === 1 ? "" : "s"} had no tool on this device, so ${summary.missing === 1 ? "its file is" : "their files are"} missing.`] : []),
      ...(unknownFee ? ["The fee for at least one step is unknown."] : []),
    ],
  };
}

export type ProjectReceipt = ReturnType<typeof buildReceipt>;

