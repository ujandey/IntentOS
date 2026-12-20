export const PSTACK_COMMIT = "37a77f767cd0a409a746e00bff005f6a9166d218";
const BASE = `https://github.com/cursor/plugins/blob/${PSTACK_COMMIT}/pstack/skills/poteto-mode/playbooks`;

export type EvidenceKind = "decision" | "references" | "skip-reason" | "variant-ids" | "switch" | "screenshot" | "observation" | "recommendation" | "repro" | "failing-check" | "patch" | "rerun-pass" | "adjacent-pass" | "before-after";

export interface PolicyStep {
  id: string;
  text: string;
  requires: EvidenceKind[][];
  after: string[];
  origin: { file: string; line: number; url: string };
}

export interface RejectedDirective {
  file: string;
  line: number;
  excerpt: string;
  category: "model-directive" | "delegation" | "hook" | "harness-command" | "repository-operation" | "network-or-shell";
}

export interface Policy {
  id: "prototype" | "regression-repair";
  skillId: string;
  steps: PolicyStep[];
  rejected: RejectedDirective[];
}

const at = (file: string, line: number) => ({ file: `vendor/pstack/playbooks/${file}`, line, url: `${BASE}/${file}#L${line}` });

export const PROTOTYPE_POLICY: Policy = {
  id: "prototype",
  skillId: "prototype",
  steps: [
    { id: "scope-decision", text: "Name the single decision the alternatives settle; with no decision there is no prototype.", requires: [["decision"]], after: [], origin: at("prototype.md", 7) },
    { id: "references", text: "When the direction is open, list missing reference material first; otherwise record why it was skipped.", requires: [["references"], ["skip-reason"]], after: ["scope-decision"], origin: at("prototype.md", 8) },
    { id: "disposable-variants", text: "Build each alternative as a disposable variant separate from the saved project.", requires: [["variant-ids"]], after: ["scope-decision"], origin: at("prototype.md", 9) },
    { id: "one-switch", text: "Put every variant behind one labelled switch.", requires: [["switch"]], after: ["disposable-variants"], origin: at("prototype.md", 10) },
    { id: "verify-surface", text: "Capture a screenshot or observed output for each variant on the real rendering surface.", requires: [["screenshot"], ["observation"]], after: ["one-switch"], origin: at("prototype.md", 11) },
    { id: "present", text: "Present the alternatives, tradeoffs and a recommendation, and say the variants are throwaway.", requires: [["recommendation"]], after: ["verify-surface"], origin: at("prototype.md", 12) },
  ],
  rejected: [
    { file: "prototype.md", line: 8, excerpt: "Search for prior art", category: "network-or-shell" },
    { file: "prototype.md", line: 9, excerpt: "CDN deps, a dev server with hot reload", category: "network-or-shell" },
    { file: "prototype.md", line: 11, excerpt: "screenshot each variant via the control skill", category: "harness-command" },
    { file: "prototype.md", line: 12, excerpt: "Hand the chosen direction to **Feature** (or `architect` for the shape)", category: "delegation" },
  ],
};

export const REGRESSION_POLICY: Policy = {
  id: "regression-repair",
  skillId: "regression-repair",
  steps: [
    { id: "reproduce", text: "Reproduce the defect on the surface where it was seen.", requires: [["repro"]], after: [], origin: at("bug-fix.md", 7) },
    { id: "failing-check", text: "Capture a check that fails because of the defect before any fix.", requires: [["failing-check"]], after: ["reproduce"], origin: at("bug-fix.md", 11) },
    { id: "smallest-patch", text: "Apply the smallest patch the evidence justifies.", requires: [["patch"]], after: ["failing-check"], origin: at("bug-fix.md", 5) },
    { id: "rerun", text: "Rerun the same check and the adjacent checks on the same surface.", requires: [["rerun-pass", "adjacent-pass"]], after: ["smallest-patch"], origin: at("bug-fix.md", 10) },
    { id: "before-after", text: "Present the failing and passing output side by side.", requires: [["before-after"]], after: ["rerun"], origin: at("bug-fix.md", 15) },
  ],
  rejected: [
    { file: "bug-fix.md", line: 3, excerpt: "Delegate investigation and the fix to subagents", category: "delegation" },
    { file: "bug-fix.md", line: 3, excerpt: "Pick each subagent's reasoning level", category: "model-directive" },
    { file: "bug-fix.md", line: 8, excerpt: "Drive a long or stubborn hunt with Cursor's `/loop` command", category: "harness-command" },
    { file: "bug-fix.md", line: 9, excerpt: "Delegate implementation to a subagent using your configured bug-fix model", category: "model-directive" },
    { file: "bug-fix.md", line: 11, excerpt: "Stage the commits so the failing repro lands before the fix in git history", category: "repository-operation" },
    { file: "bug-fix.md", line: 13, excerpt: "Run **Opening a PR**", category: "repository-operation" },
  ],
};

export const POLICIES = [PROTOTYPE_POLICY, REGRESSION_POLICY];

const DIRECTIVE_PATTERNS: [RejectedDirective["category"], RegExp][] = [
  ["delegation", /\bsub-?agents?\b|\bdelegat/i],
  ["model-directive", /\breasoning level\b|\bmodel\b.*\(default|claude-|\bgpt-/i],
  ["hook", /\bhooks?\b/i],
  ["harness-command", /`\/[a-z-]+`|\bcontrol skill\b/i],
  ["repository-operation", /\bgit\b|\bcommits?\b|\bopening a pr\b|\bpull request\b/i],
  ["network-or-shell", /\bCDN\b|\bdev server\b|\bshell\b|\bnpm (?:i|install)\b|\bcurl\b|\bsearch for prior art\b/i],
];

export function reviewDirectives(text: string): { line: number; category: RejectedDirective["category"] }[] {
  const out: { line: number; category: RejectedDirective["category"] }[] = [];
  text.split("\n").forEach((l, i) => {
    for (const [category, re] of DIRECTIVE_PATTERNS) if (re.test(l)) out.push({ line: i + 1, category });
  });
  return out;
}

export interface EvidenceRecord {
  stepId: string;
  kind: EvidenceKind;
  ref: string;
  at: number;
}

export class PolicyRun {
  private records: EvidenceRecord[] = [];
  private seq = 0;
  readonly policy: Policy;
  constructor(policy: Policy) {
    this.policy = policy;
  }

  record(stepId: string, kind: EvidenceKind, ref: string): void {
    const step = this.policy.steps.find((s) => s.id === stepId);
    if (!step) throw new Error(`unknown step ${stepId} in ${this.policy.id}`);
    if (!step.requires.some((alt) => alt.includes(kind))) throw new Error(`step ${stepId} does not accept ${kind} evidence`);
    for (const dep of step.after) if (!this.satisfied(dep)) throw new Error(`step ${stepId} needs ${dep} first`);
    if (!ref.trim()) throw new Error("evidence needs a reference");
    this.records.push({ stepId, kind, ref, at: this.seq++ });
  }

  satisfied(stepId: string): boolean {
    const step = this.policy.steps.find((s) => s.id === stepId)!;
    const kinds = new Set(this.records.filter((r) => r.stepId === stepId).map((r) => r.kind));
    return step.requires.some((alt) => alt.every((k) => kinds.has(k)));
  }

  result(): { complete: boolean; missing: string[]; evidence: EvidenceRecord[] } {
    const missing = this.policy.steps.filter((s) => !this.satisfied(s.id)).map((s) => s.id);
    return { complete: missing.length === 0, missing, evidence: [...this.records] };
  }
}

export function policyForSkills(skillIds: string[]): Policy[] {
  return POLICIES.filter((p) => skillIds.includes(p.skillId));
}

