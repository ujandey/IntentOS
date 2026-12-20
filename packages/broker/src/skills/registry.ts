import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import type { SkillSelection } from "@intentos/contracts";
import { sha256Hex } from "../digest";

const NAME = /^(?!-)(?!.*--)[a-z0-9-]{1,64}(?<!-)$/;

export interface SkillManifest {
  id: string;
  description: string;
  license: string;
  scope: string;
  domains: string[];
  tags: string[];
  triggers: string[];
  mandatory: { kind: "never" } | { kind: "domains"; values: string[] } | { kind: "tags"; values: string[] } | { kind: "always" };
  dependencies: string[];
  risk: "low" | "medium" | "high";
  estimatedTokens: number;
  latencyMs: number;
  cost: string;
  origin: string;
  sourceDigest: string;
  path: string;
}

export class SkillFormatError extends Error {}

const list = (v: string | undefined) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function parseSkillFile(text: string, dirName: string, file: string): SkillManifest {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) throw new SkillFormatError(`${file}: missing YAML frontmatter`);
  const fm = parseYaml(m[1]!) as Record<string, unknown>;
  const name = fm.name;
  if (typeof name !== "string" || !NAME.test(name)) throw new SkillFormatError(`${file}: name must be 1-64 lowercase letters, digits and single hyphens`);
  if (name !== dirName) throw new SkillFormatError(`${file}: name "${name}" must match its directory "${dirName}"`);
  const description = fm.description;
  if (typeof description !== "string" || description.length < 1 || description.length > 1024) throw new SkillFormatError(`${file}: description must be 1-1024 characters`);
  if (fm.compatibility !== undefined && (typeof fm.compatibility !== "string" || fm.compatibility.length > 500)) throw new SkillFormatError(`${file}: compatibility must be at most 500 characters`);
  const meta = (fm.metadata ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(meta)) if (typeof v !== "string") throw new SkillFormatError(`${file}: metadata.${k} must be a string`);
  const md = meta as Record<string, string>;
  const mand = md["intentos-mandatory"] ?? "never";
  const mandatory: SkillManifest["mandatory"] =
    mand === "always" ? { kind: "always" } : mand.startsWith("domains:") ? { kind: "domains", values: list(mand.slice(8)) } : mand.startsWith("tags:") ? { kind: "tags", values: list(mand.slice(5)) } : { kind: "never" };
  const risk = md["intentos-risk"] ?? "low";
  if (risk !== "low" && risk !== "medium" && risk !== "high") throw new SkillFormatError(`${file}: unknown risk ${risk}`);
  const est = Number(md["intentos-est-tokens"]);
  if (!Number.isInteger(est) || est <= 0) throw new SkillFormatError(`${file}: intentos-est-tokens must be a positive integer`);
  const origin = md["intentos-origin"];
  if (!origin) throw new SkillFormatError(`${file}: intentos-origin (provenance) is required`);
  return {
    id: name,
    description,
    license: typeof fm.license === "string" ? fm.license : "unspecified",
    scope: md["intentos-scope"] ?? "project",
    domains: list(md["intentos-domains"]),
    tags: list(md["intentos-tags"]),
    triggers: list(md["intentos-triggers"]),
    mandatory,
    dependencies: list(md["intentos-depends"]),
    risk,
    estimatedTokens: est,
    latencyMs: Number(md["intentos-latency-ms"] ?? 0) || 0,
    cost: md["intentos-cost"] ?? "unknown",
    origin,
    sourceDigest: `sha256:${sha256Hex(text)}`,
    path: file,
  };
}

export interface SelectInput {
  domain: string;
  tags: string[];
  budgetTokens: number;
}

export class SkillRegistry {
  readonly manifests: SkillManifest[];
  private constructor(manifests: SkillManifest[]) {
    this.manifests = manifests;
  }

  static async load(dir: string): Promise<SkillRegistry> {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const manifests: SkillManifest[] = [];
    for (const e of entries.filter((d) => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(dir, e.name, "SKILL.md");
      const text = await readFile(file, "utf8").catch(() => null);
      if (text === null) continue;
      manifests.push(parseSkillFile(text, e.name, file));
    }
    const ids = new Set(manifests.map((m) => m.id));
    for (const m of manifests) for (const d of m.dependencies) if (!ids.has(d)) throw new SkillFormatError(`${m.id} depends on unknown skill ${d}`);
    return new SkillRegistry(manifests);
  }

  static fromManifests(manifests: SkillManifest[]): SkillRegistry {
    return new SkillRegistry(manifests);
  }

  get(id: string): SkillManifest | null {
    return this.manifests.find((m) => m.id === id) ?? null;
  }

  async body(id: string): Promise<string | null> {
    const m = this.get(id);
    if (!m) return null;
    const text = await readFile(m.path, "utf8");
    if (`sha256:${sha256Hex(text)}` !== m.sourceDigest) throw new SkillFormatError(`${id} changed on disk since startup`);
    return text.replace(/^---[\s\S]*?\n---\r?\n?/, "").trimStart();
  }

  select(input: SelectInput): SkillSelection {
    const want = new Set(input.tags.map((t) => t.toLowerCase().trim()).filter(Boolean));
    const forDomain = (m: SkillManifest) => m.domains.includes("*") || m.domains.includes(input.domain);
    const offers = (m: SkillManifest) => new Set([...m.tags, ...m.triggers].filter((t) => want.has(t)));
    const mandatoryFor = (m: SkillManifest): string | null => {
      if (m.mandatory.kind === "always") return `${m.id} is a mandatory check for every run.`;
      if (m.mandatory.kind === "domains" && m.mandatory.values.includes(input.domain)) return `${m.id} is a mandatory check for ${input.domain} output.`;
      if (m.mandatory.kind === "tags") {
        const hit = m.mandatory.values.find((v) => want.has(v));
        if (hit) return `${m.id} is mandatory because the request is tagged "${hit}".`;
      }
      return null;
    };
    const mandatory: SkillSelection["mandatory"] = [];
    const chosen = new Set<string>();
    let tokens = 0;
    const addWithDeps = (m: SkillManifest, reason: string, into: SkillSelection["mandatory"]) => {
      for (const d of m.dependencies) {
        const dep = this.get(d)!;
        if (!chosen.has(d)) {
          chosen.add(d);
          tokens += dep.estimatedTokens;
          into.push({ id: d, reason: `${d} is loaded because ${m.id} depends on it.` });
        }
      }
      chosen.add(m.id);
      tokens += m.estimatedTokens;
      into.push({ id: m.id, reason });
    };
    for (const m of this.manifests) {
      const why = mandatoryFor(m);
      if (why) addWithDeps(m, why, mandatory);
    }
    const covered = new Set<string>();
    for (const id of chosen) for (const t of offers(this.get(id)!)) covered.add(t);
    const optional: SkillSelection["optional"] = [];
    const rejected: SkillSelection["rejected"] = [];
    const pool = this.manifests.filter((m) => !chosen.has(m.id));
    const decided = new Set<string>();
    for (const m of pool) {
      if (!forDomain(m)) {
        rejected.push({ id: m.id, reason: `${m.id} does not apply to ${input.domain} projects.` });
        decided.add(m.id);
      }
    }
    while (optional.length < 3) {
      let best: { m: SkillManifest; gain: number; overlap: number; cost: number; score: number } | null = null;
      for (const m of pool) {
        if (decided.has(m.id) || chosen.has(m.id)) continue;
        const o = offers(m);
        const gain = [...o].filter((t) => !covered.has(t)).length;
        const overlap = o.size - gain;
        if (gain === 0) continue;
        const cost = m.estimatedTokens + m.dependencies.filter((d) => !chosen.has(d)).reduce((s, d) => s + this.get(d)!.estimatedTokens, 0);
        const score = (gain - 0.25 * overlap) / cost - m.latencyMs / 1e7;
        if (!best || score > best.score || (score === best.score && m.id < best.m.id)) best = { m, gain, overlap, cost, score };
      }
      if (!best) break;
      decided.add(best.m.id);
      if (tokens + best.cost > input.budgetTokens) {
        rejected.push({ id: best.m.id, reason: `${best.m.id} would add about ${best.cost} estimated tokens and exceed the ${input.budgetTokens}-token budget.` });
        continue;
      }
      const sink: SkillSelection["mandatory"] = [];
      addWithDeps(best.m, "", sink);
      for (const s of sink.slice(0, -1)) optional.push({ id: s.id, reason: s.reason, estimatedTokens: this.get(s.id)!.estimatedTokens });
      const newTags = [...offers(best.m)].filter((t) => !covered.has(t));
      for (const t of offers(best.m)) covered.add(t);
      optional.push({ id: best.m.id, reason: `Covers ${newTags.join(", ")} that nothing else loaded covers, for about ${best.cost} estimated tokens${best.overlap ? ` (${best.overlap} overlapping tag${best.overlap > 1 ? "s" : ""} not counted)` : ""}.`, estimatedTokens: best.m.estimatedTokens });
    }
    for (const m of pool) {
      if (decided.has(m.id) || chosen.has(m.id)) continue;
      const gain = [...offers(m)].filter((t) => !covered.has(t)).length;
      rejected.push({ id: m.id, reason: gain === 0 ? `${m.id} adds nothing the selected modules do not already cover.` : `${m.id} was left out because three optional modules is the limit.` });
    }
    if (tokens > input.budgetTokens) rejected.push({ id: "budget", reason: `Mandatory checks alone need about ${tokens} estimated tokens, over the ${input.budgetTokens} budget; split the task rather than dropping a check.` });
    return { mandatory, optional, rejected: rejected.sort((a, b) => a.id.localeCompare(b.id)), estimatedTokens: tokens, budgetTokens: input.budgetTokens };
  }
}

