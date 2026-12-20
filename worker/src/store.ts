import type { IntentReport, LeaderboardRow } from "../../shared/contract";

export interface StoreConfig {
  url: string;
  key: string;
  fetch?: typeof fetch;
}

export interface RunRow {
  id: string;
  name: string;
  language: string;
  xqc_total: number;
  tokens_raw: number;
  tokens_refined: number;
  engine_tokens: number;
}

const LEADERBOARD_SCAN = 5000;
const LEADERBOARD_SIZE = 20;

export function storeConfig(env: { SUPABASE_URL?: string; SUPABASE_SERVICE_KEY?: string }): StoreConfig | null {
  const url = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_SERVICE_KEY?.trim();
  if (!url || !key || !url.startsWith("https://")) return null;
  return { url: url.replace(/\/+$/, ""), key };
}

function headers(cfg: StoreConfig): HeadersInit {
  return { apikey: cfg.key, authorization: `Bearer ${cfg.key}`, "content-type": "application/json" };
}

export function runRow(name: string, report: IntentReport): RunRow {
  return {
    id: report.runId,
    name,
    language: report.language,
    xqc_total: report.xqc.total,
    tokens_raw: report.tokens.raw,
    // The tailored build plan is added on purpose; compare like with like.
    tokens_refined: report.tokens.refined - (report.tokens.plan ?? 0),
    engine_tokens: report.tokens.engineIn + report.tokens.engineOut,
  };
}

export async function logRun(cfg: StoreConfig | null, row: RunRow): Promise<void> {
  if (!cfg) return;
  const f = cfg.fetch ?? fetch;
  const res = await f(`${cfg.url}/rest/v1/runs`, {
    method: "POST",
    redirect: "manual",
    headers: { ...headers(cfg), prefer: "return=minimal" },
    body: JSON.stringify(row),
  });
  if (!res.ok) console.error("supabase insert failed", res.status);
}

type LeaderboardSource = Pick<RunRow, "name" | "xqc_total" | "tokens_raw" | "tokens_refined">;

export function aggregateLeaderboard(rows: LeaderboardSource[]): LeaderboardRow[] {
  const byName = new Map<string, LeaderboardRow>();
  for (const r of rows) {
    const key = r.name.trim().toLowerCase();
    const row = byName.get(key) ?? { name: r.name.trim(), runs: 0, xqcTotal: 0, tokensSaved: 0 };
    row.runs += 1;
    row.xqcTotal += r.xqc_total;
    row.tokensSaved += r.tokens_raw - r.tokens_refined;
    byName.set(key, row);
  }
  return [...byName.values()]
    .sort((a, b) => b.xqcTotal - a.xqcTotal || b.tokensSaved - a.tokensSaved || b.runs - a.runs || a.name.localeCompare(b.name))
    .slice(0, LEADERBOARD_SIZE);
}

export async function leaderboard(cfg: StoreConfig | null): Promise<LeaderboardRow[]> {
  if (!cfg) return [];
  const f = cfg.fetch ?? fetch;
  const qs = `select=name,xqc_total,tokens_raw,tokens_refined&order=created_at.desc&limit=${LEADERBOARD_SCAN}`;
  const res = await f(`${cfg.url}/rest/v1/runs?${qs}`, { headers: headers(cfg), redirect: "manual" });
  if (!res.ok) {
    console.error("supabase leaderboard failed", res.status);
    return [];
  }
  return aggregateLeaderboard((await res.json()) as LeaderboardSource[]);
}

