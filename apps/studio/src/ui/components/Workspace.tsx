import { LightStudy } from "./LightStudy";
import { concepts } from "../../../../../shared/translation";
import {advise,decisions,shield} from "../../../../../shared/advisor";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PLAYTEST_HOST } from "../../shared/api";
import { features, suggestOrder } from "../../shared/preference";
import type { RuntimeMessage, TaskEvent } from "@intentos/contracts";
import type { CorrectionResult } from "../../shared/corrections";
import { applyOps } from "../../shared/edit";
import type { Project } from "../../shared/project";
import { api } from "../api";
import type { Studio } from "../useStudio";
import { Directions } from "./Directions";
import { BuiltPanel, ChecksPanel, ContentPanel, Inspector, SnapshotsPanel, TweakPanel, UserRecordPanel } from "./Panels";
import { Preview, type PreviewHandle } from "./Preview";

const DOMAIN_LABEL = { tournament: "Tournament site", shop: "Shop site", content: "Page" } as const;
const STATE_LABEL: Record<string, string> = {
  draft: "Draft",
  interpreting: "Reading your request",
  choices: "Pick a direction",
  selected: "Chosen",
  building: "Making assets",
  checking: "Checking",
  ready: "Ready",
  "needs-review": "Needs a look",
};

function BriefBar({ project, studio }: { project: Project; studio: Studio }) {
  const b = project.brief!;
  const rulesText = [...b.mustHave.map((m) => m.text), ...b.avoid.map((a) => a.text)].join(", ");
  const [title, setTitle] = useState(b.title);
  const [goal, setGoal] = useState(b.goal);
  const [rules, setRules] = useState(rulesText);
  useEffect(() => {
    setTitle(b.title);
    setGoal(b.goal);
    setRules(rulesText);
  }, [b.title, b.goal, rulesText]);
  const save = (patch: { title?: string; goal?: string; avoid?: string[]; mustHave?: string[] }) => void studio.apply((id) => api.editBrief(id, project.version, patch));
  const saveRules = () => {
    if (rules === rulesText) return;
    const parts = rules
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 16);
    save({ avoid: parts.filter((p) => /^(no|avoid|without)\s/i.test(p)).map((p) => p.replace(/^(avoid|without)\s+/i, "No ")), mustHave: parts.filter((p) => !/^(no|avoid|without)\s/i.test(p)) });
  };
  const key = (e: React.KeyboardEvent<HTMLInputElement>) => e.key === "Enter" && (e.target as HTMLInputElement).blur();
  return (
    <section className="brief" aria-label="What IntentOS understood">
      <div className="brief-line">
        <label htmlFor="b-title">Making</label>
        <input id="b-title" className="title-input" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && title !== b.title && save({ title: title.trim() })} onKeyDown={key} />
        <input aria-label="Goal" value={goal} maxLength={200} onChange={(e) => setGoal(e.target.value)} onBlur={() => goal !== b.goal && save({ goal })} onKeyDown={key} />
      </div>
      <div className="brief-line">
        <label htmlFor="b-rules">Rules</label>
        <input id="b-rules" value={rules} maxLength={1200} onChange={(e) => setRules(e.target.value)} onBlur={saveRules} onKeyDown={key} placeholder="Show the fixtures, No purple" />
      </div>
      <div className="brief-meta">
        <span className="tag">{b.outsideRenderer ? "Plan and files only" : DOMAIN_LABEL[b.domain]}</span>
        <span>{b.origin === "qwen" ? "Read by the local model on this device" : b.origin === "user" ? "Edited by you" : "Read with rules (manual mode, no model)"}</span>
        {b.uncertain.slice(0, 2).map((u) => (
          <span key={u}>{u}</span>
        ))}
      </div>
    </section>
  );
}

function Advice({project,studio}:{project:Project;studio:Studio}){
  const b=project.brief;
  if(!b)return null;
  const choices=decisions(b);
  const result=advise(b.raw,choices,project.assistance), safeguards=shield([b.raw,...choices].join(" "));
  const review=(data:object)=>void studio.apply(id=>api.review(id,{...data,version:project.version}));
  return <section className="brief" aria-label="Engineering translation">
    <label>Help level <select value={project.assistance??"auto"} onChange={e=>review({kind:"mode",value:e.target.value})}>
      <option value="auto">Automatic</option><option value="guided">Guide me</option><option value="collaborative">Compare options</option><option value="technical">Direct control</option>
    </select></label>
    {(result.question?.id==="lighting"||result.hits.some(h=>/illumination|occlusion/.test(h.name)))&&<LightStudy/>}
    {concepts(b,project.reviews).map(c=><div key={c.term}>
      <b>{c.term}</b> · {c.decision==="pending"?"Possible interpretation":c.decision==="accept"?"Confirmed for the plan":c.decision==="dismiss"?"Dismissed":c.decision}
      {c.decision!=="dismiss"&&<p>{c.explanation} {c.quote&&<small>From “{c.quote}”</small>}</p>}
      {c.basis!=="choice"&&c.decision!=="excluded"&&(["accept","dismiss"] as const).map(value=><button key={value} type="button" className="btn small" aria-pressed={c.decision===value} onClick={()=>review({kind:"concept",term:c.term,value})}>{value==="accept"?"Keep in plan":"Dismiss"}</button>)}
    </div>)}
    {result.question?.id==="scroll"&&result.hits.map(h=><p key={h.name}><b>{h.name}</b> · Optional</p>)}
    <details><summary>Why these suggestions?</summary>
      <p>{result.mode==="guided"?"I’ll start with the main task and offer reversible defaults.":result.mode==="technical"?"Your explicit technical choices take priority.":"You can choose the effect before deciding how to implement it."}</p>
    </details>
    {result.explicit.length>0&&<p>Recognized terms: {result.explicit.join(", ")}</p>}
    {choices.length>0&&<p>Direction: {choices.join(", ")}</p>}
    {safeguards.length>0&&<details><summary>Security requirements · backend unverified</summary>{safeguards.map(r=><p key={r}>{r}</p>)}</details>}
  </section>;
}

function Questions({ project, studio }: { project: Project; studio: Studio }) {
  if (!project.questions.length) return null;
  return (
    <section className="questions" aria-label="Questions">
      {project.questions.filter(q=>!project.spec||q.id!=="purpose").map((q) => (
        <div className="question" key={q.id} role="group" aria-labelledby={`q-${q.id}`}>
          <span className="qt" id={`q-${q.id}`}>
            {q.text}
          </span>
          {q.id==="scroll"&&<div style={{display:"flex",flexWrap:"wrap",gap:12,width:"100%"}}>
            {q.options.slice(0,3).map(o=><div key={o.id} style={{flex:"1 1 130px"}}>
              <div tabIndex={0} aria-label={o.label+" preview"} style={{height:100,overflowY:"auto",scrollSnapType:o.id==="2"?"y mandatory":"none",scrollBehavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",border:"1px solid currentColor"}}>
                {["01","02","03"].map((n,i)=><div key={n} style={{height:100,scrollSnapAlign:"start",position:"relative",padding:12,background:["#173d40","#365c61","#356370"][i],color:"white"}}>
                  {o.id==="1"&&<span aria-hidden style={{position:"sticky",top:10,float:"right",fontSize:32}}>◒</span>}
                  {n}<br/><button type="button" className="btn small" onClick={e=>e.currentTarget.parentElement!.parentElement!.scrollTo(0,(i+1)%3*100)}>{i===2?"Restart":"Next"}</button>
                </div>)}
              </div><small>{o.label}</small></div>)}
          </div>}
          {q.options.map((o) => (
            <button key={o.id} type="button" className="btn small" aria-pressed={q.answer === o.id && q.answeredBy === "user"} onClick={() => void studio.apply((id) => api.answer(id, q.id, o.id))}>
              {o.label}
            </button>
          ))}
          <button type="button" className="btn small quiet" aria-pressed={q.answeredBy === "default"} onClick={() => void studio.apply((id) => api.answer(id, q.id, null))}>
            Choose for me
          </button>
        </div>
      ))}
    </section>
  );
}

function ShareDialog({ project, open, onClose }: { project: Project; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.publicSpec>> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    ref.current?.showModal();
    setData(null);
    api.publicSpec(project.id).then(setData, (e) => setErr((e as Error).message));
  }, [open, project.id, project.version]);
  const download = () => {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(data.file, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(project.spec?.title ?? "site").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-playtest.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <dialog ref={ref} aria-labelledby="share-h" onClose={onClose}>
      <div className="dialog-body">
        <h2 id="share-h">Can someone try this?</h2>
        <p>Download one reviewed file and upload it to the Playtest host. Nothing is sent from here.</p>
        {err ? <p className="error">{err}</p> : null}
        {data ? (
          <>
            <div className="two-col">
              <div>
                <strong>Shared</strong>
                <ul>
                  {data.shared.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <strong>Not shared</strong>
                <ul>
                  {data.notShared.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="notice">{data.destination}</p>
            <p className="playtest-link">
              <a href={PLAYTEST_HOST} target="_blank" rel="noopener noreferrer">
                Open the Playtest host
              </a>{" "}
              <span>Upload this file there to run a 30-minute test on phones.</span>
            </p>
            <details>
              <summary>Exactly what the file contains</summary>
              <pre data-testid="public-json">{JSON.stringify(data.file, null, 2)}</pre>
            </details>
          </>
        ) : null}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            Close
          </button>
          <button type="button" className="btn primary" onClick={download} disabled={!data}>
            Download playtest file
          </button>
        </div>
      </div>
    </dialog>
  );
}

function DownloadBox({ project }: { project: Project }) {
  const [sanitized, setSanitized] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  return (
    <div className="panel-body">
      <a className="btn primary" href={`/api/projects/${project.id}/export.zip${sanitized ? "?sanitized=1" : ""}`} download data-testid="download-zip">
        Download site and handoff (ZIP)
      </a>
      <label style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 44, fontSize: 14 }}>
        <input type="checkbox" checked={sanitized} onChange={(e) => setSanitized(e.target.checked)} style={{ width: 20, height: 20 }} />
        Leave out my original words, assumptions and model logs
      </label>
      <p className="notice">
        Inside: index.html that opens offline, DESIGN.md, tokens.json, BRIEF.json, AGENTS.md, TASKS.md, BAN.md, checks.json, assets and receipt.json. {sanitized ? "" : "Your original request is included in BRIEF.json."}
      </p>
      <button
        type="button"
        className="btn"
        onClick={async () => {
          try {
            const { prompt } = await api.nextTask(project.id);
            await navigator.clipboard.writeText(prompt);
            setCopied("Copied. Paste it into any coding agent along with the unzipped folder.");
          } catch {
            setCopied("Could not copy. Open NEXT_TASK.md in the ZIP instead.");
          }
        }}
      >
        Copy next task
      </button>
      {copied ? (
        <p className="notice" role="status">
          {copied}
        </p>
      ) : null}
    </div>
  );
}

function Mixer({ project, studio }: { project: Project; studio: Studio }) {
  const ids = project.directions.map((d) => d.direction.id);
  const cur = project.selectedId ?? ids[0] ?? "";
  const [m, setM] = useState({ layoutFrom: cur, typeFrom: cur, paletteFrom: cur });
  useEffect(() => setM({ layoutFrom: cur, typeFrom: cur, paletteFrom: cur }), [cur]);
  const sel = (k: keyof typeof m, label: string) => (
    <label className="field">
      {label}
      <select value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })}>
        {project.directions.map((d, i) => (
          <option key={d.direction.id} value={d.direction.id}>
            {i + 1}. {d.direction.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="panel-body mixer">
      {sel("layoutFrom", "Layout and spacing from")}
      {sel("typeFrom", "Typeface from")}
      {sel("paletteFrom", "Colours from")}
      <button type="button" className="btn" onClick={() => void studio.apply((id) => api.mix(id, m))}>
        Mix these
      </button>
      <p className="notice">Undo puts it back.</p>
    </div>
  );
}

export function Workspace({ studio }: { studio: Studio }) {
  const project = studio.project!;
  const spec = studio.draft ?? project.spec;
  const [compare, setCompare] = useState(false);
  const [share, setShare] = useState(false);
  const [testing, setTesting] = useState<TaskEvent[] | null>(null);
  const [testMsg, setTestMsg] = useState<string | null>(null);
  const [fix, setFix] = useState("");
  const [ab, setAb] = useState<{ result: Extract<CorrectionResult, { kind: "choose" }>; showing: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const handle = useRef<PreviewHandle | null>(null);
  const testRef = useRef<TaskEvent[] | null>(null);
  const [builtOpen, setBuiltOpen] = useState(false);
  const busy = project.state === "building" || project.state === "checking" || project.state === "interpreting";
  const suggestion = useMemo(
    () => suggestOrder(project.preference, project.directions.map((d) => ({ id: d.direction.id, features: features(d.spec) })), project.selectedId),
    [project.preference, project.directions, project.selectedId],
  );
  const ordered = useMemo(() => suggestion.order.map((o) => ({ ...project.directions.find((d) => d.direction.id === o.id)!, note: o.note })), [suggestion, project.directions]);

  const finishTest = useCallback(
    async (events: TaskEvent[]) => {
      testRef.current = null;
      setTesting(null);
      const r = await studio.apply((id) => api.test(id, project.spec!.revision, events));
      if (r) setTestMsg(r.project.lastTest?.detail ?? null);
    },
    [studio, project.spec],
  );

  const onMessage = useCallback(
    (m: RuntimeMessage) => {
      if (m.kind !== "event" || !testRef.current) return;
      const next = [...testRef.current, m.event];
      testRef.current = next;
      setTesting(next);
      if (m.event.type === "goal_reached") void finishTest(next);
    },
    [finishTest],
  );

  const startTest = () => {
    setTestMsg(null);
    testRef.current = [];
    setTesting([]);
    handle.current?.send({ kind: "reset" });
  };

  const showAb = (i: number, result = ab?.result) => {
    if (!result || !project.spec) return;
    const opt = result.options[i];
    if (!opt) {
      studio.setDraft(null);
      setAb({ result, showing: -1 });
      return;
    }
    const r = applyOps(project.spec, opt.ops);
    if (r.ok) studio.setDraft(r.spec);
    setAb({ result, showing: i });
  };

  const submitFix = async () => {
    if (!fix.trim()) return;
    setNote(null);
    const r = await studio.run(() => api.correct(project.id, fix));
    if (!r) return;
    studio.setProject(r.project);
    if (r.resolution.kind === "apply") {
      setNote(`${r.resolution.label}. No model was used.`);
      setFix("");
    } else if (r.resolution.kind === "choose") showAb(0, r.resolution);
    else setNote(r.resolution.message);
  };

  if (project.questions.some(q=>q.id==="purpose"&&!q.answer)){
    return <main className="stage plan" id="main"><h1>What would help most?</h1><Questions project={project} studio={studio}/><p>Product catalogues open here. Stock and customer credit need private storage, so you’ll get a plan for those.</p></main>;
  }
  if (project.plan) {
    return (
      <main className="stage plan" id="main">
        <span className="tag cobalt">{project.plan.label}</span>
        <Questions project={project} studio={studio}/><Advice project={project} studio={studio}/>
        <h1 style={{ fontSize: 32, margin: "12px 0" }}>{project.brief?.title}</h1>
        <p>IntentOS cannot build a {project.plan.kind} here yet. It can plan it and make some of the files on this device. No website was made from this request.</p>
        {project.plan.missingInputs.map((m) => (
          <p key={m} className="result fail">
            {m}
          </p>
        ))}
        {project.plan.sections.map((s) => (
          <section key={s.title}>
            <h3>{s.title}</h3>
            <ul>
              {s.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </section>
        ))}
        <section>
          <h3>Files made on this device</h3>
          {project.assets.length ? (
            <ul>
              {project.assets.map((a) => (
                <li key={a.file}>
                  {a.artifact.mediaType}, {a.artifact.bytes} bytes ({a.artifact.provenance.adapterId})
                </li>
              ))}
            </ul>
          ) : (
            <p className="notice">None yet.</p>
          )}
        </section>
        <a className="btn primary" href={`/api/projects/${project.id}/export.zip`} download>
          Download plan and files (ZIP)
        </a>
      </main>
    );
  }

  const showDirections = !project.spec || compare;
  return (
    <div className="studio">
      <div className="main-col">
        {project.brief ? <BriefBar project={project} studio={studio} /> : null}
        <Questions project={project} studio={studio} />
        <Advice project={project} studio={studio}/>
        {project.spec ? (
          <div className="toolbar" role="toolbar" aria-label="Site actions">
            <button type="button" className="btn small" aria-pressed={compare} onClick={() => setCompare(!compare)}>
              Compare
            </button>
            <button type="button" className="btn small" disabled={!project.history.past.length} onClick={() => void studio.apply((id) => api.undo(id))}>
              Undo
            </button>
            <button type="button" className="btn small" disabled={!project.history.future.length} onClick={() => void studio.apply((id) => api.redo(id))}>
              Redo
            </button>
            <button type="button" className="btn small" onClick={startTest} disabled={!!testing || compare}>
              Test
            </button>
            <button type="button" className="btn small" onClick={() => setShare(true)}>
              Can someone try this?
            </button>
            <span className="spacer" />
            <span className="state" aria-live="polite">
              {studio.saving ? "Saving…" : `${STATE_LABEL[project.state] ?? project.state} · saved`}
            </span>
          </div>
        ) : null}
        <main className="stage" id="main">
          {studio.error ? (
            <p className="error" role="alert">
              {studio.error}
            </p>
          ) : null}
          {project.lastError ? <p className="notice">{project.lastError}</p> : null}
          {showDirections ? (
            <>
              <h2 style={{ fontSize: 20, marginBottom: 12 }}>{project.spec ? "Compare the directions" : "Three directions with your content"}</h2>
              <details className="why-order" data-testid="why-order">
                <summary>Why this order</summary>
                <p>{suggestion.why}</p>
              </details>
              <Directions directions={ordered} goal={project.goal} currentId={project.selectedId} busy={busy} onUse={(id) => {
                setCompare(false);
                void studio.apply((pid) => api.select(pid, id));
              }} />
            </>
          ) : spec ? (
            <>
              {testing ? (
                <div className="testbar" role="status">
                  <span>
                    Try it in the preview: <strong>{project.goal?.text}</strong>
                  </span>
                  <span className="num">{testing.length} events</span>
                  <button type="button" className="btn small" onClick={() => void finishTest(testing)}>
                    Stop test
                  </button>
                </div>
              ) : null}
              {testMsg && project.lastTest ? (
                <div className={`result${project.lastTest.passed ? "" : " fail"}`} role="status">
                  {project.lastTest.passed ? "It works. " : "Not yet. "}
                  {testMsg}
                </div>
              ) : null}
              {ab ? (
                <div className="abbar" role="group" aria-label="Compare a correction">
                  <span>{ab.result.question}</span>
                  <button type="button" className="btn small" aria-pressed={ab.showing === -1} onClick={() => showAb(-1)}>
                    A: as it is
                  </button>
                  {ab.result.options.map((o, i) => (
                    <button key={o.label} type="button" className="btn small" aria-pressed={ab.showing === i} onClick={() => showAb(i)}>
                      {String.fromCharCode(66 + i)}: {o.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn small primary"
                    onClick={() => {
                      const o = ab.result.options[ab.showing];
                      setAb(null);
                      studio.setDraft(null);
                      if (o) studio.commit(o.ops, o.label, "correction");
                    }}
                  >
                    Keep this one
                  </button>
                </div>
              ) : null}
              <Preview spec={spec} goal={project.goal} title={`Preview of ${spec.title}`} onMessage={onMessage} handleRef={(h) => (handle.current = h)} />
            </>
          ) : null}
        </main>
      </div>
      {project.spec && spec ? (
        <aside className="side-col" aria-label="Tweak and download">
          <div className="panel-body" style={{ paddingTop: 16 }}>
            <Inspector project={project} modelRequestsSinceLaunch={studio.status?.modelRequestsSinceLaunch ?? null} />
            <form
              className="row-inline"
              onSubmit={(e) => {
                e.preventDefault();
                void submitFix();
              }}
            >
              <label className="field">
                Tell it what to fix
                <input value={fix} maxLength={300} onChange={(e) => setFix(e.target.value)} placeholder="you ruined the spacing, undo just that" />
              </label>
              <button type="submit" className="btn small" disabled={!fix.trim()}>
                Fix
              </button>
            </form>
            {note ? (
              <p className="notice" role="status">
                {note}
              </p>
            ) : null}
          </div>
          <details className="panel" open>
            <summary>Tweak</summary>
            <TweakPanel spec={spec} project={project} commit={studio.commit} />
          </details>
          <details className="panel">
            <summary>Mix and match</summary>
            <Mixer project={project} studio={studio} />
          </details>
          <details className="panel">
            <summary>Words and items</summary>
            <ContentPanel spec={spec} commit={studio.commit} />
          </details>
          <details className="panel" open>
            <summary>Download</summary>
            <DownloadBox project={project} />
          </details>
          <details className="panel">
            <summary>
              Checks{" "}
              <span className="num" style={{ fontWeight: 400, fontSize: 13 }}>
                {project.checks.filter((c) => c.status === "pass").length}/{project.checks.length} pass
              </span>
            </summary>
            <ChecksPanel project={project} />
          </details>
          <details className="panel">
            <summary>Saved versions</summary>
            <SnapshotsPanel project={project} apply={studio.apply} />
          </details>
          <details className="panel">
            <summary>Real user record</summary>
            <UserRecordPanel project={project} apply={studio.apply} />
          </details>
          <details className="panel" onToggle={(e) => setBuiltOpen((e.target as HTMLDetailsElement).open)}>
            <summary>How this was built</summary>
            <BuiltPanel
              open={builtOpen}
              project={project}
              events={studio.events}
              onDelete={async () => {
                if (!confirm("Delete this project from this device? This cannot be undone.")) return;
                await studio.run(() => api.remove(project.id));
                studio.newProject();
              }}
            />
          </details>
        </aside>
      ) : null}
      <ShareDialog project={project} open={share} onClose={() => setShare(false)} />
    </div>
  );
}
