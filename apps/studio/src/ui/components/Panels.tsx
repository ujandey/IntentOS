import { useEffect, useState } from "react";
import type { SiteSpec } from "@intentos/contracts";
import { CONTROLS } from "../../shared/controls";
import type { RunEvent } from "../../shared/api";
import type { EditOp } from "../../shared/edit";
import { allowedPalettes, bannedFamilies } from "../../shared/palettes";
import type { Project } from "../../shared/project";
import type { ContextView } from "../../server/context";
import { api } from "../api";

type Commit = (ops: EditOp[], label: string, source?: "control" | "content" | "correction" | "mix") => void;

export function Inspector({ project, modelRequestsSinceLaunch }: { project: Project; modelRequestsSinceLaunch: number | null }) {
  const edits = project.history.past.filter((h) => h.source !== "select").length;
  const editModelCalls = project.ledger.attempts.filter((a) => a.purpose === "edit").length;
  return (
    <div className="inspector" aria-live="polite">
      <span>Model requests for this project</span>
      <span className="big" data-testid="model-requests">
        {project.ledger.modelRequests}
      </span>
      <span>Edits made</span>
      <span className="big" data-testid="edit-count">
        {edits}
      </span>
      <span className="sub">
        Edits used {editModelCalls} model request{editModelCalls === 1 ? "" : "s"}. Controls redraw on this device. Revision <span className="num">{project.spec?.revision ?? 0}</span>
        {modelRequestsSinceLaunch !== null ? (
          <>
            , <span className="num">{modelRequestsSinceLaunch}</span> model requests since the studio started
          </>
        ) : null}
        .
      </span>
    </div>
  );
}

export function TweakPanel({ spec, project, commit }: { spec: SiteSpec; project: Project; commit: Commit }) {
  const fams = bannedFamilies(project.brief?.avoid.map((a) => a.text) ?? []);
  const palettes = allowedPalettes(fams);
  return (
    <div className="panel-body">
      {CONTROLS.map((c) => {
        const id = `ctl-${c.path.replace(/\./g, "-")}`;
        if (c.kind === "range") {
          const v = Number(c.path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], spec));
          return (
            <div className="control" key={c.path}>
              <div className="control-head">
                <label htmlFor={id}>{c.label}</label>
                <span className="num">{c.step < 1 ? v.toFixed(2) : v}</span>
              </div>
              <input id={id} type="range" min={c.min} max={c.max} step={c.step} value={v} onChange={(e) => commit([{ path: c.path, value: Number(e.target.value) }], c.label)} />
              <div className="range-ends" aria-hidden="true">
                <span>{c.minLabel}</span>
                <span>{c.maxLabel}</span>
              </div>
            </div>
          );
        }
        if (c.kind === "choice") {
          const v = String(c.path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], spec));
          return (
            <div className="control" key={c.path} role="group" aria-labelledby={id}>
              <div className="control-head">
                <span id={id}>{c.label}</span>
              </div>
              <div className="seg">
                {c.options.map((o) => (
                  <button key={o.value} type="button" className="btn small" aria-pressed={v === o.value} onClick={() => commit([{ path: c.path, value: o.value }], `${c.label}: ${o.label}`)}>
                    {o.label}
                  </button>
                ))}
              </div>
            </div>
          );
        }
        const on = Boolean(c.path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], spec));
        return (
          <div className="control" key={c.path}>
            <button type="button" className="btn small" aria-pressed={on} onClick={() => commit([{ path: c.path, value: !on }], c.label)}>
              {c.label}: {on ? "on" : "off"}
            </button>
          </div>
        );
      })}
      <div className="control" role="group" aria-labelledby="pal-h">
        <div className="control-head">
          <span id="pal-h">Colours</span>
          {fams.length ? <span className="notice">No {fams.join(", ")} offered</span> : null}
        </div>
        <div className="swatches">
          {palettes.map((p) => {
            const cur = JSON.stringify(p.palette) === JSON.stringify(spec.tokens.palette);
            return (
              <button
                key={p.id}
                type="button"
                className="swatch"
                aria-pressed={cur}
                aria-label={p.name}
                title={p.name}
                onClick={() => commit(Object.entries(p.palette).map(([k, v]) => ({ path: `tokens.palette.${k}`, value: v })), `Colours: ${p.name}`)}
              >
                <span style={{ background: p.palette.bg }} />
                <span style={{ background: p.palette.accent }} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function ContentPanel({ spec, commit }: { spec: SiteSpec; commit: Commit }) {
  const field = (label: string, path: string, value: string | number | null, opts: { type?: string; wide?: boolean; max?: number } = {}) => (
    <label className={`field${opts.wide ? " wide" : ""}`} key={path}>
      {label}
      <DeferredInput
        type={opts.type ?? "text"}
        value={value === null ? "" : String(value)}
        maxLength={opts.max ?? 80}
        onCommit={(v) => commit([{ path, value: opts.type === "number" ? (v === "" ? null : Number(v)) : v === "" && path.endsWith("time") ? null : v }], `Edited ${label.toLowerCase()}`, "content")}
      />
    </label>
  );
  const c = spec.content;
  return (
    <div className="panel-body">
      {field("Title", "title", spec.title)}
      {field("Tagline", "tagline", spec.tagline, { max: 160 })}
      {c.sample ? (
        <p className="notice">
          This is sample data. Replace it, then mark it as yours.{" "}
          <button type="button" className="btn small" onClick={() => commit([{ path: "content.sample", value: false }], "Marked content as real", "content")}>
            It is my real data now
          </button>
        </p>
      ) : null}
      {c.kind === "tournament"
        ? c.fixtures.map((f, i) => (
            <div className="fixture-edit" key={f.id}>
              {field(`Match ${i + 1}, side A`, `content.fixtures.${i}.a`, f.a, { max: 60 })}
              {field(`Match ${i + 1}, side B`, `content.fixtures.${i}.b`, f.b, { max: 60 })}
              {field(`Match ${i + 1} time`, `content.fixtures.${i}.time`, f.time, { max: 20 })}
              {field(`Match ${i + 1} court`, `content.fixtures.${i}.court`, f.court, { max: 20 })}
            </div>
          ))
        : null}
      {c.kind === "shop"
        ? c.items.map((it, i) => (
            <div className="fixture-edit" key={it.id}>
              {field(`Item ${i + 1} name`, `content.items.${i}.name`, it.name, { max: 60 })}
              {field(`Item ${i + 1} price (₹)`, `content.items.${i}.price`, it.price, { type: "number" })}
              {field(`Item ${i + 1} description`, `content.items.${i}.blurb`, it.blurb, { wide: true, max: 160 })}
            </div>
          ))
        : null}
      {c.kind === "content"
        ? c.sections.map((s, i) => (
            <div className="fixture-edit" key={s.id}>
              {field(`Section ${i + 1} heading`, `content.sections.${i}.heading`, s.heading, { wide: true, max: 100 })}
              {field(`Section ${i + 1} text`, `content.sections.${i}.body`, s.body, { wide: true, max: 800 })}
            </div>
          ))
        : null}
    </div>
  );
}

function DeferredInput({ value, onCommit, type, maxLength }: { value: string; onCommit: (v: string) => void; type: string; maxLength: number }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      type={type}
      value={v}
      maxLength={maxLength}
      min={type === "number" ? 0 : undefined}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

export function ChecksPanel({ project }: { project: Project }) {
  if (!project.checks.length) return <div className="panel-body notice">Checks run when you choose a direction.</div>;
  return (
    <div className="panel-body">
      <ul className="checks">
        {project.checks.map((c) => (
          <li key={c.id}>
            <span className={`st ${c.status}`}>{c.status === "unchecked" ? "not run" : c.status}</span>
            <span>
              {c.label}
              <small>{c.detail}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SnapshotsPanel({ project, apply }: { project: Project; apply: (fn: (id: string) => Promise<{ project: Project }>) => Promise<unknown> }) {
  const [name, setName] = useState("");
  return (
    <div className="panel-body">
      <form
        className="row-inline"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          void apply((id) => api.snapshot(id, name.trim()));
          setName("");
        }}
      >
        <label className="field">
          Name this version
          <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Before the big change" />
        </label>
        <button type="submit" className="btn small" disabled={!name.trim()}>
          Save version
        </button>
      </form>
      {project.snapshots.length === 0 ? <p className="notice">No saved versions yet. Every edit is saved automatically; named versions are for going back.</p> : null}
      <ul className="checks">
        {project.snapshots
          .slice()
          .reverse()
          .map((s) => (
            <li key={s.id} style={{ gridTemplateColumns: "1fr auto" }}>
              <span>
                {s.name}
                <small className="num">{new Date(s.at).toLocaleString()}</small>
              </span>
              <span className="seg">
                <button type="button" className="btn small" onClick={() => void apply((id) => api.restore(id, s.id))}>
                  Restore
                </button>
                <button type="button" className="btn small quiet" onClick={() => void apply((id) => api.deleteSnapshot(id, s.id))} aria-label={`Delete ${s.name}`}>
                  Delete
                </button>
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

const ns = (v: number | null) => (v === null ? "n/a" : `${Math.round(v / 1e6)} ms`);

export function BuiltPanel({ project, events, onDelete, open }: { project: Project; events: RunEvent[]; onDelete: () => void; open: boolean }) {
  const b = project.brief;
  const w = project.preference.weights;
  return (
    <div className="panel-body">
      <dl className="kv">
        <dt>Brief</dt>
        <dd>{b?.origin === "qwen" ? `Read by ${project.ledger.attempts.filter((a) => a.ok && a.purpose !== "edit").at(-1)?.model ?? "local model"}` : b?.origin === "user" ? "Edited by you" : "Keyword rules (manual mode)"}</dd>
        <dt>Language</dt>
        <dd>{b?.language ?? "n/a"}</dd>
        <dt>Left device</dt>
        <dd>{project.ledger.leftDevice.length ? project.ledger.leftDevice.join("; ") : "Nothing"}</dd>
        <dt>API fees</dt>
        <dd>{project.ledger.receipts.some((r) => r.usage.feeInr === null) ? "Unknown for at least one step" : `₹${project.ledger.receipts.reduce((s, r) => s + (r.usage.feeInr ?? 0), 0)}`}</dd>
      </dl>
      {project.briefNotes.length ? (
        <ul className="notice" style={{ margin: 0, paddingLeft: 18 }}>
          {project.briefNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}
      {b ? (
        <div>
          <h3 style={{ fontSize: 14 }}>What it understood</h3>
          <ul className="checks">
            {[...b.mustHave, ...b.avoid, ...b.constraints].map((c) => (
              <li key={c.text + c.evidence}>
                <span className="st">{c.confidence}</span>
                <span>
                  {c.text}
                  <small>From: {c.evidence}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div>
        <h3 style={{ fontSize: 14 }}>Model attempts</h3>
        {project.ledger.attempts.length === 0 ? (
          <p className="notice">None. Nothing was sent to a model.</p>
        ) : (
          <table className="metrics">
            <thead>
              <tr>
                <th>Step</th>
                <th>OK</th>
                <th>In</th>
                <th>Out</th>
                <th>Load</th>
                <th>Total</th>
                <th>End</th>
              </tr>
            </thead>
            <tbody>
              {project.ledger.attempts.map((a, i) => (
                <tr key={i} title={a.error ?? ""}>
                  <td>{a.purpose}</td>
                  <td>{a.ok ? "yes" : "no"}</td>
                  <td>{a.prompt_eval_count ?? "n/a"}</td>
                  <td>{a.eval_count ?? "n/a"}</td>
                  <td>{ns(a.load_duration)}</td>
                  <td>{ns(a.total_duration)}</td>
                  <td>{a.done_reason ?? a.error?.slice(0, 18) ?? "n/a"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <ContextPanel project={project} open={open} />
      <div>
        <h3 style={{ fontSize: 14 }}>Assets</h3>
        {project.assets.length === 0 ? <p className="notice">None yet.</p> : null}
        <ul className="checks">
          {project.assets.map((a) => (
            <li key={a.file}>
              <span className="st">{a.artifact.mediaType.split("/")[1]}</span>
              <span>
                {a.artifact.provenance.operation} by {a.artifact.provenance.adapterId}
                <small className="num">
                  {a.artifact.bytes} bytes, sha256 {a.artifact.digest.slice(0, 12)}, {a.artifact.license}
                </small>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 style={{ fontSize: 14 }}>Taste so far</h3>
        <p className="notice">
          Learned from {project.preference.updates} comparison{project.preference.updates === 1 ? "" : "s"}. Your explicit choices always win over these.
        </p>
        <dl className="kv">
          {Object.entries(w).map(([k, v]) => (
            <div key={k} style={{ display: "contents" }}>
              <dt>{k}</dt>
              <dd>{v.toFixed(3)}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div>
        <h3 style={{ fontSize: 14 }}>Run events</h3>
        <ul className="log mono">
          {events.length === 0 ? <li>No events in this session yet.</li> : null}
          {events.map((e, i) => (
            <li key={i}>
              {e.at.slice(11, 19)} {e.phase} {e.outcome} {e.message}
            </li>
          ))}
        </ul>
      </div>
      <button type="button" className="btn small" onClick={onDelete}>
        Delete this project
      </button>
    </div>
  );
}

export function ContextPanel({ project, open }: { project: Project; open: boolean }) {
  const [data, setData] = useState<ContextView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    api.context(project.id).then(
      (r) => alive && (setData(r.context), setErr(null)),
      (e) => alive && setErr((e as Error).message),
    );
    return () => {
      alive = false;
    };
  }, [open, project.id, project.version]);
  if (err) return <p className="error">{err}</p>;
  if (!data) return <p className="notice">{open ? "Reading the context…" : ""}</p>;
  const s = data.skills;
  return (
    <div className="ctx" data-testid="context-inspector">
      <h3>Context for the next model step</h3>
      <p className="notice">{data.note}</p>
      <h4>
        Skills loaded: <span className="num">{s.loaded.length}</span> of <span className="num">{s.available.length}</span> available
      </h4>
      <ul className="checks">
        {s.loaded.map((k) => (
          <li key={k.id}>
            <span className="st">{k.mandatory ? "required" : "chosen"}</span>
            <span>
              <span className="mono">{k.id}</span>
              <small>{k.reason}</small>
            </span>
          </li>
        ))}
      </ul>
      <details className="sub-details">
        <summary>Not loaded ({s.notLoaded.length})</summary>
        <ul className="checks">
          {s.notLoaded.map((k) => (
            <li key={k.id}>
              <span className="st">skipped</span>
              <span>
                <span className="mono">{k.id}</span>
                <small>{k.reason}</small>
              </span>
            </li>
          ))}
        </ul>
      </details>
      <p className="notice">
        Picked from what this project needs:{" "}
        {s.tags.map((t, i) => (
          <span key={t.tag}>
            {i ? "; " : ""}
            <span className="mono">{t.tag}</span> ({t.why.replace(/\.$/, "")})
          </span>
        ))}
        .
      </p>
      <dl className="kv">
        <dt>Raw material</dt>
        <dd className="num" data-testid="ctx-raw">{data.rawBytes} bytes</dd>
        <dt>Supplied</dt>
        <dd className="num" data-testid="ctx-supplied">{data.suppliedBytes} bytes</dd>
        <dt>Tokens (estimate)</dt>
        <dd>
          <span className="num">about {data.estimatedTokens.value}</span> of a <span className="num">{data.budgetTokens}</span> budget{data.overBudget ? ", over budget: the task would be split" : ""}
          <small className="est">{data.estimatedTokens.label}</small>
        </dd>
        <dt>Tokens (measured)</dt>
        <dd>
          {data.measured.promptTokens === null ? "none" : <span className="num">{data.measured.promptTokens}</span>}
          <small className="est">{data.measured.label}</small>
        </dd>
      </dl>
      <details className="sub-details">
        <summary>Order supplied ({data.sections.loaded.length} parts)</summary>
        <ol className="log mono">
          {data.sections.loaded.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      </details>
      <h4>Retrieval example</h4>
      {data.retrieval ? (
        <div className="retrieval">
          <p>
            One older observation is left out of the context and stored by its digest <code className="mono">{data.retrieval.handle}</code> (<span className="num">{data.retrieval.bytes}</span> bytes). Looking it up returns <span className="num">{data.retrieval.retrievedBytes}</span> bytes and the digest {data.retrieval.digestMatches ? "matches" : "does not match"}.
          </p>
          <pre className="mono">{data.retrieval.excerpt}</pre>
        </div>
      ) : (
        <p className="notice">Nothing is stored by digest yet. Older results are stored once there is more than one; choose a direction to make some.</p>
      )}
    </div>
  );
}

export function UserRecordPanel({ project, apply }: { project: Project; apply: (fn: (id: string) => Promise<{ project: Project }>) => Promise<unknown> }) {
  const rec = project.userRecord ?? null;
  const [request, setRequest] = useState(rec?.request ?? "");
  const [feedback, setFeedback] = useState(rec?.feedback ?? "");
  const [change, setChange] = useState(rec?.change ?? "");
  const [consent, setConsent] = useState(rec?.consent ?? false);
  const [include, setInclude] = useState(rec?.includeInExport ?? false);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    setRequest(rec?.request ?? "");
    setFeedback(rec?.feedback ?? "");
    setChange(rec?.change ?? "");
    setConsent(rec?.consent ?? false);
    setInclude(rec?.includeInExport ?? false);
  }, [project.id, rec?.updatedAt]);
  const hasText = !!(request.trim() || feedback.trim() || change.trim());
  return (
    <form
      className="panel-body user-record"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaved(null);
        const r = await apply((id) => api.saveUserRecord(id, { request, feedback, change, consent, includeInExport: consent && include }));
        if (r) setSaved("Saved on this device.");
      }}
    >
      <p className="notice">Write down what one real person asked for, what they said after trying it and what you changed. It stays on this device.</p>
      <p className="hint" id="ur-hint">
        Do not include names, phone numbers or anything else that identifies them.
      </p>
      <label className="check">
        <input type="checkbox" checked={consent} onChange={(e) => (setConsent(e.target.checked), e.target.checked ? null : setInclude(false))} />
        They agreed to have their feedback written down here
      </label>
      <label className="field">
        What they asked for, in their words
        <textarea value={request} maxLength={2000} rows={3} disabled={!consent} aria-describedby="ur-hint" onChange={(e) => setRequest(e.target.value)} />
      </label>
      <label className="field">
        Their feedback after trying it
        <textarea value={feedback} maxLength={2000} rows={3} disabled={!consent} aria-describedby="ur-hint" onChange={(e) => setFeedback(e.target.value)} />
      </label>
      <label className="field">
        What you changed because of it
        <textarea value={change} maxLength={2000} rows={3} disabled={!consent} aria-describedby="ur-hint" onChange={(e) => setChange(e.target.value)} />
      </label>
      <label className="check">
        <input type="checkbox" checked={include} disabled={!consent} onChange={(e) => setInclude(e.target.checked)} />
        Include in export as USER_RECORD.md
      </label>
      <p className="notice">Not included in the sanitized export. This is your own note; it does not mean any event, venue or organiser endorses the project.</p>
      <div className="row-actions">
        <button type="submit" className="btn small" disabled={!consent && hasText}>
          Save record
        </button>
        {rec ? (
          <button
            type="button"
            className="btn small quiet"
            onClick={async () => {
              const r = await apply((id) => api.deleteUserRecord(id));
              if (r) setSaved("Deleted.");
            }}
          >
            Delete record
          </button>
        ) : null}
      </div>
      {saved ? (
        <p className="notice" role="status">
          {saved}
        </p>
      ) : null}
    </form>
  );
}
