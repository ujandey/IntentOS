import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { WebTailor } from "../../../shared/contract";
import { DIRECTIONS, classifyLink, paletteFor, pickThree, rankDirections, type FigmaChoice, type Ranked, type Reference } from "../../../shared/tailor";
import { readReference } from "../api";
import { Thinking } from "../components/Thinking";
import { Preview, BuildSkeleton } from "./Preview";
import { readImage } from "./readImage";
import "./tailor.css";

export interface TailorState {
  directionId: string;
  picked: boolean;
  reference: Reference | null;
  figma: FigmaChoice;
  figmaUrl: string;
}

export const initialTailor = (web: WebTailor): TailorState => ({ directionId: web.chosen, picked: false, reference: null, figma: "unasked", figmaUrl: "" });

interface Props {
  web: WebTailor;
  transcript: string;
  state: TailorState;
  onChange: (update: (prev: TailorState) => TailorState) => void;
  /** The report is being re-run (an answer to the clarifying question is in flight). */
  rerunning?: boolean;
}

/**
 * Stand-in for the tailor while /api/refine is in flight for a website request, or after it failed.
 * The skeleton's stage names describe the work, they are not measured progress; the timer is real elapsed time.
 * "generating" only means the request is out;
 * "error" means it came back failed.
 */
export function TailorPending({ status, onRetry }: { status: "generating" | "error"; onRetry?: () => void }) {
  const failed = status === "error";
  return (
    <section className="tl-panel tl-pending" aria-labelledby="tailor-pending-h" aria-busy={!failed}>
      <p className="tl-kicker">Pick a look</p>
      <h3 id="tailor-pending-h" className="tl-h">{failed ? "The looks could not be cut." : "Cutting three looks for your site."}</h3>
      <p className="tl-sub">
        {failed ? "The request failed before anything came back. Nothing was changed." : "They appear here as soon as your prompt is ready."}
      </p>
      <div className="tl-stage tl-stage-wait" data-status={status}>
        <BuildSkeleton failed={failed} />
        <div className="tl-wait">
          <Thinking label={failed ? "Request failed" : "Request sent, waiting for your prompt"} status={failed ? "error" : "working"} timer={!failed} />
          {failed && onRetry && <button type="button" className="tl-btn primary" onClick={onRetry}>Try again</button>}
        </div>
      </div>
    </section>
  );
}

const dir = (id: string) => DIRECTIONS.find((d) => d.id === id)!;

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="tl-btn mini" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* user can select */ } }}>
      {done ? "Copied" : "Copy"}
    </button>
  );
}

export function TailorPanel({ web, transcript, state, onChange, rerunning = false }: Props) {
  const [skip, setSkip] = useState<string[]>([]);
  const [refOpen, setRefOpen] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<TailorState>) => onChange((prev) => ({ ...prev, ...patch }));

  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb); }, [thumb]);

  const ranked: Ranked[] = useMemo(() => (state.reference ? rankDirections(transcript, state.reference) : web.ranked), [state.reference, transcript, web.ranked]);
  const three = useMemo(() => {
    const t = pickThree(ranked, skip);
    return t.length ? t : pickThree(ranked);
  }, [ranked, skip]);

  const setKey = three.map((r) => r.id).join("|");
  const subject = web.subject;
  // Which look the carousel is resting on (its details show below). A new set of three starts on the best match.
  const [at, setAt] = useState({ key: setKey, i: 0 });
  const focusI = at.key === setKey ? Math.min(at.i, three.length - 1) : 0;
  const focus = (i: number) => setAt({ key: setKey, i });
  const pick = (i: number) => {
    const r = three[i];
    if (!r) return;
    focus(i);
    set({ directionId: r.id, picked: true });
  };
  const group = useId();

  async function onFile(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const ref = await readImage(file);
      if (thumb) URL.revokeObjectURL(thumb);
      setThumb(URL.createObjectURL(file));
      const best = rankDirections(transcript, ref)[0]!.id;
      setSkip([]);
      onChange((prev) => ({ ...prev, reference: ref, directionId: prev.picked ? prev.directionId : best }));
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onLink() {
    const c = classifyLink(link);
    if (!c) return setNote("That does not look like a link.");
    setNote(null);
    if (c.kind === "figma") {
      onChange((prev) => ({ ...prev, figmaUrl: c.url, figma: prev.figma === "declined" ? "unasked" : prev.figma }));
      setNote("That is a Figma design. Connect Figma below so the builder can read it.");
      return;
    }
    setBusy(true);
    try {
      const r = await readReference(c.url);
      const ref: Reference = { ...r, kind: "url" };
      if (thumb) URL.revokeObjectURL(thumb);
      setThumb(null);
      setSkip([]);
      const best = rankDirections(transcript, ref)[0]!.id;
      onChange((prev) => ({ ...prev, reference: ref, directionId: prev.picked ? prev.directionId : best }));
      if (r.note && !r.palette) setNote(r.note);
    } catch (e) {
      // Even if the Worker cannot read it, the agent can open it with Playwright.
      if ((e as Error).message !== "Cancelled.") setNote(`${(e as Error).message} The builder will still open it with its browser.`);
      onChange((prev) => ({ ...prev, reference: { kind: "url", label: new URL(c.url).hostname, url: c.url } }));
    } finally {
      setBusy(false);
    }
  }

  const chosen = dir(state.directionId);
  const figmaOn = state.figma === "manual" || state.figma === "agent";
  const figmaBad = state.figmaUrl.trim() !== "" && classifyLink(state.figmaUrl)?.kind !== "figma";
  const working = busy || rerunning;
  const best = ranked[0]?.id;
  const shown = three[focusI]!;
  const shownDir = dir(shown.id);
  const shownOn = state.directionId === shown.id;

  return (
    <section className="tl-panel" aria-labelledby="tailor-h">
      <p className="tl-kicker">Pick a look</p>
      <h3 id="tailor-h" className="tl-h">Which of these feels like {subject ? <em>{subject}</em> : "your site"}?</h3>
      <p className="tl-sub">Three looks cut for what you said, best fit first. Pick the one you vibe with; your prompt updates instantly.</p>

      <div className="tl-stage tl-live" data-working={working ? "" : undefined} data-focus={focusI} key={setKey}>
            {three.map((r, i) => {
              const d = dir(r.id);
              const on = state.directionId === r.id;
              const front = i === focusI;
              return (
                <div key={r.id} className="tl-live-card" data-front={front ? "" : undefined} data-on={on ? "" : undefined} style={{ animationDelay: `${i * 90}ms` }}>
                  <div className="tl-chrome" aria-hidden="true"><i /><i /><i /><span>{d.name}</span></div>
                  <Preview d={d} title={subject} palette={paletteFor(d, transcript, state.reference).palette} live={front && !working} />
                  <button type="button" className="tl-live-hit" tabIndex={-1} aria-label={front ? `Use the ${d.name} look` : `Bring the ${d.name} look forward`} onClick={() => (front ? pick(i) : focus(i))} />
                </div>
              );
            })}
            {working && (
              <div className="tl-veil">
                {rerunning && !busy && <Thinking label="Re-cutting your prompt" timer={false} />}
              </div>
            )}
      </div>
      {!working && <p className="tl-hint" aria-hidden="true">Live preview &middot; click a side look to bring it forward, click the front one to pick it</p>}

          <div className="tl-tabs" role="radiogroup" aria-labelledby="tailor-h">
            {three.map((r, i) => {
              const d = dir(r.id);
              const on = state.directionId === r.id;
              return (
                <label key={r.id} className="tl-tab" data-on={on ? "" : undefined} data-focus={i === focusI ? "" : undefined}>
                  <input type="radio" name={group} checked={on} onChange={() => pick(i)} onClick={() => focus(i)} aria-describedby={i === focusI ? "tl-detail" : undefined} />
                  <span className="tl-tab-name">{d.name}</span>
                  <span className="tl-tab-meta">
                    <span className="tl-tab-fit">{r.confidence}% fit</span>
                    {on ? <span className="tl-badge on">Selected</span> : r.id === best ? <span className="tl-badge">Best match</span> : null}
                  </span>
                  <span className="tl-bar" aria-hidden="true"><span style={{ transform: `scaleX(${r.confidence / 100})` }} /></span>
                </label>
              );
            })}
          </div>

          <div className="tl-detail" id="tl-detail" key={shown.id}>
            <div className="tl-detail-main">
              <p className="tl-detail-name">
                {shownDir.name}
                {shown.id === best && <span className="tl-badge">Best match</span>}
                {shownOn && <span className="tl-badge on">Selected</span>}
              </p>
              <p className="tl-detail-vibe">{shownDir.vibe}</p>
              <p className="tl-detail-why">Because {shown.reasons.join(", ")}.</p>
            </div>
            <div className="tl-detail-side">
              <p className="tl-fit">
                <span className="tl-fit-num">{shown.confidence}%</span> fit
              </p>
              <span className="tl-bar big" aria-hidden="true"><span style={{ transform: `scaleX(${shown.confidence / 100})` }} /></span>
              <span className="tl-swatches" aria-hidden="true">
                {Object.entries(paletteFor(shownDir, transcript, state.reference).palette).filter(([k]) => k !== "surface").map(([k, c]) => <span key={k} style={{ background: c }} />)}
              </span>
              <button type="button" className={`tl-btn ${shownOn ? "" : "primary"}`} aria-pressed={shownOn} onClick={() => pick(focusI)}>
                {shownOn ? "Selected" : "Use this look"}
              </button>
            </div>
          </div>

      <div className="tl-actions">
        <button type="button" className="tl-btn" onClick={() => setSkip((s) => [...new Set([...s, ...three.map((x) => x.id)])].slice(-(DIRECTIONS.length - 3)))}>
          None of these, show me others
        </button>
        <button type="button" className="tl-btn" aria-expanded={refOpen} onClick={() => setRefOpen((o) => !o)}>
          I have a reference in mind
        </button>
      </div>

      {refOpen && (
        <div className="tl-ref-box">
          <div className="tl-ref-col">
            <p className="tl-ref-h">A photo or screenshot</p>
            <p className="tl-note">A Pinterest pin, a poster, a site you love. Read on this device; never uploaded.</p>
            <input ref={fileRef} type="file" accept="image/*" className="tl-sr" onChange={(e) => onFile(e.target.files?.[0])} id="ref-file" />
            <label htmlFor="ref-file" className="tl-btn" aria-disabled={busy}>Choose image</label>
          </div>
          <div className="tl-ref-col">
            <p className="tl-ref-h">Or a link</p>
            <p className="tl-note">Any website, or a Figma design link.</p>
            <form className="tl-ref-link" onSubmit={(e) => { e.preventDefault(); onLink(); }}>
              <label className="tl-sr" htmlFor="ref-url">Reference link</label>
              <input id="ref-url" className="tl-input" type="url" inputMode="url" placeholder="https://…" value={link} onChange={(e) => setLink(e.target.value)} />
              <button className="tl-btn" disabled={busy || !link.trim()}>Use it</button>
            </form>
          </div>
        </div>
      )}
      {busy && <p className="tl-note"><Thinking compact label="Studying your reference" /></p>}
      {note && <p className="tl-note" role="status">{note}</p>}

      {state.reference && (
        <div className="tl-chip">
          {thumb && <img src={thumb} alt="" width={48} height={48} />}
          <div>
            <strong>Re-tailored to your reference</strong>
            <span className="tl-note"> {state.reference.label}</span>
            {state.reference.palette?.length ? (
              <span className="tl-swatches" aria-label={`Colours found: ${state.reference.palette.join(", ")}`}>
                {state.reference.palette.map((c) => <span key={c} style={{ background: c }} title={c} />)}
              </span>
            ) : null}
          </div>
          <button type="button" className="tl-link" onClick={() => { set({ reference: null }); setThumb(null); }}>Remove</button>
        </div>
      )}

      <div className="tl-figma">
        {state.figma === "unasked" && (
          <>
            <p className="tl-ref-h">Got a design in Figma?</p>
            <p className="tl-note">Connect Figma and the builder reads your actual frames, colours and spacing instead of guessing from words.</p>
            <div className="tl-actions">
              <button type="button" className="tl-btn primary" onClick={() => set({ figma: "agent" })}>Connect Figma</button>
              <button type="button" className="tl-btn ghost" onClick={() => set({ figma: "declined" })}>No thanks</button>
            </div>
          </>
        )}
        {figmaOn && (
          <>
            <p className="tl-ref-h">Figma: how should we set it up?</p>
            <div className="tl-seg" role="radiogroup" aria-label="Figma setup">
              <label className="tl-seg-opt" data-on={state.figma === "agent" ? "" : undefined}>
                <input type="radio" name="figma" checked={state.figma === "agent"} onChange={() => set({ figma: "agent" })} />Let the builder do it
              </label>
              <label className="tl-seg-opt" data-on={state.figma === "manual" ? "" : undefined}>
                <input type="radio" name="figma" checked={state.figma === "manual"} onChange={() => set({ figma: "manual" })} />I&rsquo;ll do it myself
              </label>
            </div>
            {state.figma === "agent" ? (
              <p className="tl-body">The builder installs the Figma connector and opens a browser tab. You click <strong>Allow access</strong> once (Figma only lets the account owner approve). That&rsquo;s it.</p>
            ) : (
              <ol className="tl-steps">
                <li>In your project terminal: <code>claude mcp add --transport http figma https://mcp.figma.com/mcp</code> <Copy text="claude mcp add --transport http figma https://mcp.figma.com/mcp" /></li>
                <li>In Claude Code type <code>/mcp</code>, pick <strong>figma</strong>, press <strong>Authenticate</strong>, then <strong>Allow access</strong> in the browser.</li>
                <li>Paste your frame link below (right-click the frame &gt; Copy link to selection).</li>
              </ol>
            )}
            <label className="tl-label" htmlFor="figma-url">Frame link (optional)</label>
            <input id="figma-url" type="url" className="tl-input tl-figma-url" placeholder="https://www.figma.com/design/…" value={state.figmaUrl} onChange={(e) => set({ figmaUrl: e.target.value })} aria-describedby="figma-url-note" aria-invalid={figmaBad} />
            {figmaBad && <p id="figma-url-note" className="tl-error">That is not a Figma link, so the builder will ask you for one instead.</p>}
            <p className="tl-note">Free Figma accounts get about 20 design reads a month, so the builder reads each frame once and keeps a copy.</p>
            <button type="button" className="tl-link" onClick={() => set({ figma: "declined" })}>Turn Figma off</button>
          </>
        )}
        {state.figma === "declined" && (
          <p className="tl-note">Figma skipped. <button type="button" className="tl-link" onClick={() => set({ figma: "unasked" })}>Changed your mind?</button></p>
        )}
      </div>

      <p className="tl-done" role="status" aria-live="polite">
        <span className="tl-dot" style={{ background: chosen.palette.accent }} aria-hidden="true" />
        <span>Tailored to <strong>{chosen.name}</strong>{state.reference ? " + your reference" : ""}{figmaOn ? " + Figma" : ""}. The prompt and kit below are updated.</span>
      </p>
    </section>
  );
}
