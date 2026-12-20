import type { AdapterManifest, CapabilityRequest, PriceEvidence, ProbeResult, RoutingDecision } from "@intentos/contracts";
import { REDISTRIBUTABLE_LICENSES, isRemote } from "./types";

export interface PlanInput {
  request: CapabilityRequest;
  manifests: AdapterManifest[];
  probes: Record<string, ProbeResult>;
  estimates: Record<string, PriceEvidence>;
  inputMimes: string[];
  allowRemote: boolean;
  budgetRemainingInr: number;
  blocked: Record<string, string>;
  platform: NodeJS.Platform;
  now: Date;
}

export interface RankedCandidate {
  adapterId: string;
  substitution: boolean;
  remote: boolean;
  expectedChargeInr: number | null;
  costClass: PriceEvidence["costClass"];
  ceilingInr: number | null;
  needsConsent: boolean;
  consentWhy: string | null;
}

export interface Plan {
  decision: RoutingDecision;
  ranked: RankedCandidate[];
}

export function relevantManifests(request: CapabilityRequest, manifests: AdapterManifest[]): AdapterManifest[] {
  const ops = new Set([request.operation, ...request.acceptableSubstitutions]);
  return manifests.filter((m) => m.operations.some((op) => ops.has(op))).sort((a, b) => a.id.localeCompare(b.id));
}

export function mimeMatches(accepted: string, actual: string): boolean {
  if (accepted === "*/*" || accepted === actual) return true;
  if (accepted.endsWith("/*")) return actual.startsWith(accepted.slice(0, -1));
  return false;
}

function inr(amount: number): string {
  return `₹${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

function seconds(ms: number): string {
  return ms >= 1000 ? `${Math.round(ms / 100) / 10} s` : `${ms} ms`;
}

function evidenceCurrent(price: PriceEvidence, now: Date): boolean {
  if (!price.checkedAt) return false;
  if (price.expiresAt && Date.parse(price.expiresAt) <= now.getTime()) return false;
  return true;
}

function effectiveCost(price: PriceEvidence, now: Date): { cls: PriceEvidence["costClass"]; amount: number | null } {
  if (price.costClass === "free_local" || price.costClass === "unavailable") return { cls: price.costClass, amount: price.costClass === "free_local" ? 0 : null };
  if (price.costClass === "unknown" || !evidenceCurrent(price, now)) return { cls: "unknown", amount: null };
  if (price.costClass === "free_remote_quota") return { cls: price.costClass, amount: 0 };
  return { cls: price.costClass, amount: price.amountInr };
}

function preferred(request: CapabilityRequest, m: AdapterManifest): boolean {
  const c = request.constraints;
  return c.preferAdapter === m.id || c.preferTransport === m.transport || c.preferProvider === m.provider;
}

type Judged = { m: AdapterManifest; eligible: false; reason: string } | { m: AdapterManifest; eligible: true; candidate: RankedCandidate; preferred: boolean };

function judge(input: PlanInput, m: AdapterManifest): Judged {
  const { request } = input;
  const no = (reason: string): Judged => ({ m, eligible: false, reason });
  const substitution = !m.operations.includes(request.operation);
  if (!substitution && !m.outputTypes.some((t) => mimeMatches(t, request.outputMime))) {
    return no(`${m.id} cannot produce ${request.outputMime}; it outputs ${m.outputTypes.join(", ")}.`);
  }
  if (!m.platforms.includes("any") && !m.platforms.includes(input.platform as "darwin" | "linux" | "win32")) {
    return no(`${m.id} does not run on ${input.platform}.`);
  }
  const remote = isRemote(m);
  if (remote && request.locality === "local_only") return no(`${m.id} would send data to ${m.dataDestinations.join(", ") || "a remote service"}, but this request must stay on this device.`);
  if (remote && !input.allowRemote) return no(`${m.id} is a connected service and connected services are turned off.`);
  if (request.licenseRequirement === "redistributable" && !REDISTRIBUTABLE_LICENSES.has(m.license)) {
    return no(`${m.id} output is under "${m.license}", which is not verified as redistributable.`);
  }
  if (m.inputTypes.length > 0 && !input.inputMimes.some((have) => m.inputTypes.some((t) => mimeMatches(t, have)))) {
    return no(`${m.id} needs a ${m.inputTypes.join(" or ")} input and none was supplied.`);
  }
  const probe = input.probes[m.id];
  if (!probe) return no(`${m.id} was not probed, so it is treated as unavailable.`);
  if (!probe.available) return no(`${m.id} is unavailable: ${probe.reason}`);
  if (input.blocked[m.id]) return no(`${m.id} has an unreconciled billable attempt (${input.blocked[m.id]}), so it will not be retried.`);
  const price = input.estimates[m.id] ?? m.price;
  const cost = effectiveCost(price, input.now);
  const cap = Math.min(request.budgetInr, input.budgetRemainingInr);
  if (cost.cls === "unavailable") return no(`${m.id} has no usable pricing or access (${price.source}).`);
  if (cost.amount === null) {
    if (cap <= 0) return no(`${m.id} has an unknown price, so it is blocked under the ${inr(0)} cap.`);
  } else if (cost.amount > cap) {
    return no(`${m.id} costs ${inr(cost.amount)}, over the ${inr(cap)} cap.`);
  }
  const charged = cost.cls !== "free_local" && cost.cls !== "free_remote_quota";
  const whyParts: string[] = [];
  if (remote) whyParts.push(`sends data to ${m.dataDestinations.join(", ") || "a remote service"}`);
  if (charged) whyParts.push(cost.amount === null ? `price unknown, ceiling ${inr(cap)}` : `costs ${inr(cost.amount)}`);
  if (substitution) whyParts.push(`substitutes ${m.operations.join("/")} for ${request.operation}`);
  return {
    m,
    eligible: true,
    preferred: preferred(request, m),
    candidate: {
      adapterId: m.id,
      substitution,
      remote,
      expectedChargeInr: cost.amount,
      costClass: cost.cls,
      ceilingInr: charged ? cap : cost.amount === 0 ? 0 : null,
      needsConsent: remote || charged || substitution,
      consentWhy: whyParts.length ? whyParts.join("; ") : null,
    },
  };
}

function isFallbackOf(j: Extract<Judged, { eligible: true }>, others: Extract<Judged, { eligible: true }>[]): boolean {
  return others.some((o) => o.m.id !== j.m.id && o.m.fallbackIds.includes(j.m.id) && !j.m.fallbackIds.includes(o.m.id));
}

function rankKey(j: Extract<Judged, { eligible: true }>, all: Extract<Judged, { eligible: true }>[]): (number | string)[] {
  return [
    j.candidate.substitution ? 1 : 0,
    j.preferred ? 0 : 1,
    j.candidate.expectedChargeInr ?? Number.POSITIVE_INFINITY,
    j.candidate.remote ? 1 : 0,
    isFallbackOf(j, all) ? 1 : 0,
    j.m.timeoutMs,
    j.m.id,
  ];
}

function compareKeys(a: (number | string)[], b: (number | string)[]): number {
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x - y;
    return String(x).localeCompare(String(y));
  }
  return 0;
}

function eligibleSentence(j: Extract<Judged, { eligible: true }>, rank: number): string {
  const where = j.candidate.remote ? `connected (${j.m.dataDestinations.join(", ")})` : "on this device";
  const cost = j.candidate.expectedChargeInr === null ? "price unknown" : j.candidate.expectedChargeInr === 0 ? `${inr(0)}` : inr(j.candidate.expectedChargeInr);
  const extras = [j.preferred ? "matches your preference" : null, j.candidate.substitution ? "is a substitute operation" : null].filter(Boolean);
  return `${j.m.id} is eligible, runs ${where} via ${j.m.transport}, ${cost}, declared timeout ${seconds(j.m.timeoutMs)}${extras.length ? ", " + extras.join(", ") : ""}; ranked #${rank}.`;
}

export function planRequest(input: PlanInput): Plan {
  const relevant = relevantManifests(input.request, input.manifests);
  const judged = relevant.map((m) => judge(input, m));
  const pool = judged.filter((j): j is Extract<Judged, { eligible: true }> => j.eligible);
  const eligible = [...pool].sort((a, b) => compareKeys(rankKey(a, pool), rankKey(b, pool)));
  const rankOf = new Map(eligible.map((j, i) => [j.m.id, i + 1]));
  const considered = judged.map((j) => ({
    adapterId: j.m.id,
    eligible: j.eligible,
    reason: j.eligible ? eligibleSentence(j, rankOf.get(j.m.id)!) : j.reason,
  }));
  const chosen = eligible[0] ?? null;
  let explanation: string;
  if (chosen) {
    const runnerUp = eligible[1];
    explanation = `Chose ${chosen.m.id} for ${input.request.operation}${runnerUp ? ` over ${runnerUp.m.id}` : ""} because it ${describeWin(chosen, runnerUp)}.`;
  } else if (relevant.length === 0) {
    explanation = `No installed tool performs ${input.request.operation}.`;
  } else {
    const missingInput = judged.find((j) => !j.eligible && j.reason.includes("input and none was supplied"));
    explanation = missingInput
      ? `Nothing can run yet: ${input.request.operation} needs ${missingInput.m.inputTypes.join(" or ")} input, so ask the user to add it.`
      : `No eligible tool for ${input.request.operation}; see each candidate for the reason.`;
  }
  return {
    decision: { requestId: input.request.id, chosen: chosen?.m.id ?? null, considered, explanation },
    ranked: eligible.map((j) => j.candidate),
  };
}

function describeWin(a: Extract<Judged, { eligible: true }>, b: Extract<Judged, { eligible: true }> | undefined): string {
  if (!b) return a.candidate.remote ? "is the only eligible route" : "is the only eligible route and runs on this device";
  if (a.candidate.substitution !== b.candidate.substitution) return "performs the requested operation rather than a substitute";
  if (a.preferred !== b.preferred) return "matches the stated preference";
  if ((a.candidate.expectedChargeInr ?? Infinity) !== (b.candidate.expectedChargeInr ?? Infinity)) return "has the lower expected charge";
  if (a.candidate.remote !== b.candidate.remote) return "runs on this device";
  if (a.m.fallbackIds.includes(b.m.id) && !b.m.fallbackIds.includes(a.m.id)) return `is the primary route and ${b.m.id} is its declared fallback`;
  if (a.m.timeoutMs !== b.m.timeoutMs) return "has the shorter declared timeout";
  return "wins the tie-break by id";
}

