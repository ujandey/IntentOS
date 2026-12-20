import { z } from "zod";

export const OperationSchema = z.enum([
  "web.layout",
  "image.court_svg",
  "audio.sfx_wav",
  "slides.html",
  "video.trim",
  "video.thumbnail",
  "design.lint_tokens",
  "design.detect_slop",
  "assets.search",
  "ui.variants",
  "game.physics",
]);
export type Operation = z.infer<typeof OperationSchema>;

export const CostClassSchema = z.enum(["free_local", "free_remote_quota", "connected_credits", "metered", "unknown", "unavailable"]);
export type CostClass = z.infer<typeof CostClassSchema>;

export const TransportSchema = z.enum(["library", "local_worker", "mcp_stdio", "authenticated_api"]);
export type Transport = z.infer<typeof TransportSchema>;

export const CapabilityRequestSchema = z.strictObject({
  id: z.string().max(64),
  operation: OperationSchema,
  outputMime: z.string().max(64),
  constraints: z.record(z.string().max(40), z.union([z.string().max(200), z.number(), z.boolean()])),
  inputArtifactIds: z.array(z.string().max(80)).max(8),
  acceptableSubstitutions: z.array(OperationSchema).max(4),
  locality: z.enum(["local_only", "allow_remote"]),
  licenseRequirement: z.enum(["redistributable", "personal_use_ok"]),
  budgetInr: z.number().nonnegative(),
  dependsOn: z.array(z.string().max(64)).max(8),
});
export type CapabilityRequest = z.infer<typeof CapabilityRequestSchema>;

export interface PriceEvidence {
  costClass: CostClass;
  amountInr: number | null;
  source: string;
  checkedAt: string | null;
  expiresAt: string | null;
}

export interface AdapterManifest {
  id: string;
  provider: string;
  version: string;
  operations: Operation[];
  inputTypes: string[];
  outputTypes: string[];
  transport: Transport;
  platforms: ("darwin" | "linux" | "win32" | "any")[];
  offline: boolean;
  attribution: string | null;
  license: string;
  authorizationScopes: string[];
  price: PriceEvidence;
  dataDestinations: string[];
  timeoutMs: number;
  fallbackIds: string[];
}

export interface Artifact {
  id: string;
  mediaType: string;
  bytes: number;
  digest: string;
  source: string;
  license: string;
  attribution: string | null;
  localPath: string | null;
  provenance: { adapterId: string; operation: Operation | "import"; inputDigest: string; createdAt: string };
}

export interface MeasuredUsage {
  wallMs: number;
  modelRequests: number;
  remoteRequests: number;
  feeInr: number | null;
  tokensIn: number | null;
  tokensOut: number | null;
}

export type ProbeResult = { available: true; detail: string } | { available: false; reason: string; recovery: string | null };

export type ExecuteResult =
  | { ok: true; artifacts: Artifact[]; usage: MeasuredUsage; limitations: string[] }
  | { ok: false; error: string; usage: MeasuredUsage; retryable: boolean; ambiguousBilling: boolean };

export interface Adapter {
  manifest: AdapterManifest;
  probe(signal: AbortSignal): Promise<ProbeResult>;
  estimate(req: CapabilityRequest): Promise<PriceEvidence>;
  execute(req: CapabilityRequest, inputs: Artifact[], signal: AbortSignal): Promise<ExecuteResult>;
  validate(result: ExecuteResult, req: CapabilityRequest): Promise<{ ok: boolean; problems: string[] }>;
  cancel(requestId: string): Promise<void>;
  dispose(): Promise<void>;
}

export interface RoutingDecision {
  requestId: string;
  chosen: string | null;
  considered: { adapterId: string; eligible: boolean; reason: string }[];
  ranked?: string[];
  explanation: string;
}

export interface Receipt {
  runId: string;
  requestId: string;
  decision: RoutingDecision;
  outcome: "ok" | "failed" | "skipped" | "cancelled";
  artifacts: string[];
  usage: MeasuredUsage;
  leftDevice: string[];
  limitations: string[];
}

export type BrokerEvent =
  | { kind: "planned"; requestId: string; decision: RoutingDecision; at: string }
  | { kind: "started"; requestId: string; adapterId: string; at: string }
  | { kind: "finished"; requestId: string; receipt: Receipt; at: string }
  | { kind: "consent_needed"; requestId: string; adapterId: string; leavesDevice: string[]; why: string; ceilingInr: number | null; at: string };

export interface RunOptions {
  signal: AbortSignal;
  onEvent: (e: BrokerEvent) => void;
  consented: string[];
}

export interface SkillSelection {
  mandatory: { id: string; reason: string }[];
  optional: { id: string; reason: string; estimatedTokens: number }[];
  rejected: { id: string; reason: string }[];
  estimatedTokens: number;
  budgetTokens: number;
}

export interface Broker {
  adapters(): AdapterManifest[];
  probeAll(signal: AbortSignal): Promise<Record<string, ProbeResult>>;
  plan(requests: CapabilityRequest[]): Promise<RoutingDecision[]>;
  run(requests: CapabilityRequest[], opts: RunOptions): Promise<{ receipts: Receipt[]; artifacts: Artifact[] }>;
  artifactBytes(artifactId: string): Promise<Uint8Array | null>;
  importArtifact(bytes: Uint8Array, meta: { mediaType: string; source: string; license: string; attribution: string | null }): Promise<Artifact>;
  selectSkills(input: { domain: string; tags: string[]; budgetTokens: number }): SkillSelection;
  dispose(): Promise<void>;
}

