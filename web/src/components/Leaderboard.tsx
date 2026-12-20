import { useCallback, useEffect, useState } from "react";
import type { LeaderboardRow } from "../../../shared/contract";
import { leaderboard } from "../api";
import { Thinking } from "./Thinking";

export function Leaderboard({ me }: { me: string }) {
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await leaderboard());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="card board" aria-labelledby="board-h" aria-busy={loading}>
      <div className="card-head">
        <h2 id="board-h" className="section-title">Leaderboard</h2>
        <button type="button" className="btn small" onClick={load} disabled={loading}>
          {loading ? "Loading…" : "Refresh"}
        </button>
      </div>
      {error ? (
        <div className="alert" role="alert">
          <p><strong>Could not load the leaderboard.</strong> {error}</p>
          <button type="button" className="btn small" onClick={load}>Try again</button>
        </div>
      ) : rows === null ? (
        <p className="board-loading"><Thinking label="Loading the leaderboard" /></p>
      ) : rows.length === 0 ? (
        <div className="empty">
          <p>No runs yet.</p>
          <p className="muted small">Refine a prompt and you will show up here.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Runs, xQc phrases and estimated tokens saved per person</caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Name</th>
                <th scope="col" className="num">Runs</th>
                <th scope="col" className="num">xQc total</th>
                <th scope="col" className="num">Tokens saved <span className="muted">(est.)</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.name + i} className={r.name === me ? "me" : undefined}>
                  <td>{i + 1}</td>
                  <th scope="row">{r.name}{r.name === me && <span className="badge">you</span>}</th>
                  <td className="num">{r.runs.toLocaleString()}</td>
                  <td className="num">{r.xqcTotal.toLocaleString()}</td>
                  <td className="num">{r.tokensSaved.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

