import { describe, expect, it } from "vitest";
import { aggregateLeaderboard, leaderboard, logRun, storeConfig, type RunRow } from "../src/store";

function fakeSupabase(rows: unknown[]) {
  const inserted: unknown[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get("authorization");
    if (auth !== "Bearer service-key") return new Response("unauthorized", { status: 401 });
    if (init?.method === "POST" && url === "https://x.supabase.co/rest/v1/runs") {
      inserted.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 201 });
    }
    if (url.startsWith("https://x.supabase.co/rest/v1/runs?select=name,xqc_total,tokens_raw,tokens_refined")) return Response.json(rows);
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return { f, inserted };
}

const row: RunRow = { id: "id-1", name: "Ana", language: "en", xqc_total: 5, tokens_raw: 134, tokens_refined: 90, engine_tokens: 900 };

describe("store", () => {
  it("is disabled without both secrets", async () => {
    expect(storeConfig({})).toBeNull();
    expect(storeConfig({ SUPABASE_URL: "https://x.supabase.co" })).toBeNull();
    expect(await leaderboard(null)).toEqual([]);
    await expect(logRun(null, row)).resolves.toBeUndefined();
  });

  it("strips a trailing slash from the URL", () => {
    expect(storeConfig({ SUPABASE_URL: "https://x.supabase.co/", SUPABASE_SERVICE_KEY: "k" })).toEqual({ url: "https://x.supabase.co", key: "k" });
  });

  it("inserts the run row and reads back the leaderboard", async () => {
    const db = fakeSupabase([
      { name: "Ana", xqc_total: 5, tokens_raw: 134, tokens_refined: 90 },
      { name: "ana ", xqc_total: 3, tokens_raw: 91, tokens_refined: 100 },
      { name: "Bo", xqc_total: 0, tokens_raw: 88, tokens_refined: 40 },
    ]);
    const cfg = { url: "https://x.supabase.co", key: "service-key", fetch: db.f };
    await logRun(cfg, row);
    expect(db.inserted).toEqual([row]);
    expect(await leaderboard(cfg)).toEqual([
      { name: "Ana", runs: 2, xqcTotal: 8, tokensSaved: 35 },
      { name: "Bo", runs: 1, xqcTotal: 0, tokensSaved: 48 },
    ]);
  });

  it("returns an empty leaderboard when Supabase errors", async () => {
    const db = fakeSupabase([]);
    expect(await leaderboard({ url: "https://x.supabase.co", key: "wrong", fetch: db.f })).toEqual([]);
  });

  it("sorts by xQc total, then tokens saved", () => {
    expect(
      aggregateLeaderboard([
        { name: "A", xqc_total: 1, tokens_raw: 10, tokens_refined: 5 },
        { name: "B", xqc_total: 1, tokens_raw: 50, tokens_refined: 5 },
        { name: "C", xqc_total: 2, tokens_raw: 0, tokens_refined: 0 },
      ]).map((r) => r.name),
    ).toEqual(["C", "B", "A"]);
  });
});

