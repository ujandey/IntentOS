import { useState } from "react";
import { api } from "./api";
import { Composer } from "./components/Composer";
import { BrokenProjects, RecordedView } from "./components/Recorded";
import { Workspace } from "./components/Workspace";
import { useStudio, type Studio } from "./useStudio";

function Header({ studio }: { studio: Studio }) {
  const [open, setOpen] = useState(false);
  const s = studio.status;
  const p = studio.project;
  const local = !p || (p.ledger.leftDevice.length === 0 && p.ledger.receipts.every((r) => r.usage.feeInr === 0));
  const label = !s ? "Checking model" : s.ollama.chosen ? `${s.ollama.chosen} on this device` : "Manual mode";
  return (
    <header className="topbar">
      <a href="#main" className="visually-hidden">
        Skip to content
      </a>
      <span className="wordmark">
        Intent<span>OS</span>
      </span>
      <label className="visually-hidden" htmlFor="switcher">
        Project
      </label>
      <select
        id="switcher"
        className="switcher"
        value={p?.id ?? ""}
        onFocus={() => void studio.refreshList()}
        onChange={(e) => (e.target.value ? void studio.open(e.target.value) : studio.newProject())}
      >
        <option value="">New project</option>
        {studio.projects.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      {p ? (
        <button type="button" className="btn small" onClick={studio.newProject}>
          New
        </button>
      ) : null}
      <span className="spacer" />
      {s && local ? <span className="fee">On this device · ₹0 API fees</span> : null}
      <button type="button" className="status-chip" aria-expanded={open} aria-controls="model-pop" onClick={() => setOpen(!open)}>
        <span className={`dot${s?.ollama.chosen ? " on" : ""}`} aria-hidden="true" />
        {label}
      </button>
      {open && s ? (
        <div className="popover" id="model-pop" role="region" aria-label="Model details">
          <h2>{s.ollama.chosen ? "Local model ready" : "No local model in use"}</h2>
          {s.ollama.chosen ? (
            <p>
              IntentOS uses <code>{s.ollama.chosen}</code> through Ollama {s.ollama.version ? `v${s.ollama.version}` : ""} on 127.0.0.1. Your words do not leave this device.
              {s.ollama.alternatives.length ? ` Also installed: ${s.ollama.alternatives.join(", ")}.` : ""}
            </p>
          ) : (
            <>
              <p>{s.ollama.reachable ? "Ollama is running, but qwen3.5:4b or qwen3.5:2b is not installed." : "Ollama is not running on this computer."} Everything still works with simple rules.</p>
              <p>
                To add it: install Ollama from ollama.com, then run <code>{s.ollama.install}</code>. On a weaker computer use <code>ollama pull qwen3.5:2b</code>. To keep Ollama fully offline, set <code>OLLAMA_NO_CLOUD=1</code> and restart Ollama.
              </p>
            </>
          )}
          <p className="num">Model requests since start: {s.modelRequestsSinceLaunch}</p>
          <button type="button" className="btn small" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      ) : null}
    </header>
  );
}

export function App() {
  const studio = useStudio();
  const p = studio.project;
  const composing = !p || p.state === "draft" || p.state === "interpreting";
  const [recorded, setRecorded] = useState(false);
  return (
    <>
      <Header studio={studio} />
      {recorded ? (
        <RecordedView onClose={() => setRecorded(false)} />
      ) : composing ? (
        <>
        <BrokenProjects broken={studio.broken} onRecover={(id) => void studio.recover(id)} />
        <Composer
          onRecorded={() => setRecorded(true)}
          status={studio.status}
          initial={p?.raw ?? ""}
          busy={p?.state === "interpreting"}
          events={studio.events}
          runId={studio.runId}
          error={studio.error}
          lastError={p?.lastError ?? null}
          projectId={p?.id ?? null}
          onSubmit={(raw, mode) => void studio.interpret(raw, mode)}
          onCancel={() => studio.runId && void api.cancel(studio.runId)}
        />
        </>
      ) : (
        <Workspace studio={studio} />
      )}
    </>
  );
}
