import { useEffect, useState } from "react";
import type { RecordedRun } from "../../server/recorded";
import { api } from "../api";
import { Preview } from "./Preview";

export function RecordedView({ onClose }: { onClose: () => void }) {
  const [run, setRun] = useState<RecordedRun | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api.recorded().then((r) => setRun(r.recorded), (e) => setErr((e as Error).message));
  }, []);
  const changed = run?.files.filter((f) => !f.matches) ?? [];
  return (
    <main className="recorded" id="main" aria-labelledby="rec-h">
      <div className="recorded-head">
        <span className="tag cobalt">Recorded run</span>
        <h1 id="rec-h">{run?.spec?.title ?? "Recorded run"}</h1>
        <button type="button" className="btn" onClick={onClose}>
          Back to the studio
        </button>
      </div>
      {err ? <p className="error">{err}</p> : null}
      {run ? (
        <>
          <p className="recorded-meta">
            Read-only. Made on <span className="num">{run.recordedAt.slice(0, 10)}</span> at <span className="num">{run.recordedAt.slice(11, 16)}</span> UTC in {run.mode} mode by <code className="mono">{run.command}</code>. Nothing here is live and nothing you do here is saved.
          </p>
          <p className={run.unchanged ? "result" : "result fail"} role="status">
            {run.unchanged ? `All ${run.files.length} files match the hashes saved when it was recorded.` : `${changed.length} file${changed.length === 1 ? "" : "s"} changed since it was recorded: ${changed.map((f) => f.path).slice(0, 4).join(", ")}. Record it again.`}
          </p>
          <div className="recorded-grid">
            <div className="recorded-preview">{run.spec ? <Preview spec={run.spec} goal={run.goal} title={`Recorded preview of ${run.spec.title}`} /> : <p className="error">The recorded site.json could not be read.</p>}</div>
            <div className="recorded-side">
              <h2>What it asked for</h2>
              <p className="quote">{run.request}</p>
              <h2>Steps</h2>
              <ol className="steps">
                {run.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <h2>Checks at the time</h2>
              <ul className="checks">
                {run.checks.map((c) => (
                  <li key={c.id}>
                    <span className={`st ${c.status}`}>{c.status === "unchecked" ? "not run" : c.status}</span>
                    <span>
                      {c.label}
                      <small>{c.detail}</small>
                    </span>
                  </li>
                ))}
              </ul>
              <details>
                <summary>Files in the export</summary>
                <ul className="files mono">
                  {run.files.map((f) => (
                    <li key={f.path}>
                      {f.path} <span className="num">{f.bytes} bytes</span>
                      {f.matches ? "" : " (changed)"}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          </div>
        </>
      ) : null}
    </main>
  );
}

export function BrokenProjects({ broken, onRecover }: { broken: { id: string; problem: string; recoverable: boolean }[]; onRecover: (id: string) => void }) {
  if (!broken.length) return null;
  return (
    <section className="broken" aria-labelledby="broken-h" role="alert">
      <h2 id="broken-h">{broken.length === 1 ? "One saved project could not be opened" : `${broken.length} saved projects could not be opened`}</h2>
      <p className="notice">The files are damaged. Nothing was changed or deleted on disk.</p>
      <ul>
        {broken.map((b) => (
          <li key={b.id}>
            <span>
              Project <span className="mono">{b.id.slice(0, 8)}</span>: {b.problem}
              {b.recoverable ? null : <small>No earlier version could be read either. The damaged file is still in the folder data/projects/{b.id}.</small>}
            </span>
            {b.recoverable ? (
              <button type="button" className="btn small" onClick={() => onRecover(b.id)}>
                Restore last good version
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
