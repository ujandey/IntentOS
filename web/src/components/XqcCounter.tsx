import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { IntentReport } from "../../../shared/contract";

const STAGGER_MS = 420;
const LINGER_MS = 1600;
const MAX_STICKERS = 24;

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

function Sticker({ index }: { index: number }) {
  const [broken, setBroken] = useState(false);
  const style = {
    left: `${12 + ((index * 0.618 + rand(index + 1) * 0.2) % 1) * 76}%`,
    top: `${18 + rand(index + 7) * 64}%`,
    "--rot": `${Math.round(rand(index + 13) * 50 - 25)}deg`,
    animationDelay: `${index * STAGGER_MS}ms`,
  } as CSSProperties;
  return broken ? (
    <div className="sticker sticker-text" style={style}>xQc</div>
  ) : (
    <img className="sticker" style={style} src="/xqc.png" alt="" draggable={false} onError={() => setBroken(true)} />
  );
}

export function XqcCounter({ xqc }: { xqc: IntentReport["xqc"] }) {
  const reduced = useMemo(prefersReducedMotion, []);
  const total = xqc.hits.reduce((n, h) => n + h.count, 0);
  const shown = Math.min(total, MAX_STICKERS);
  const [phase, setPhase] = useState<"smash" | "done">(reduced || total === 0 ? "done" : "smash");

  useEffect(() => {
    if (phase !== "smash") return;
    const timers: number[] = [];
    for (let i = 0; i < shown; i++) {
      timers.push(
        window.setTimeout(() => {
          document.documentElement.classList.remove("shake");
          void document.documentElement.offsetWidth;
          document.documentElement.classList.add("shake");
        }, i * STAGGER_MS + 180),
      );
    }
    timers.push(window.setTimeout(() => setPhase("done"), shown * STAGGER_MS + LINGER_MS));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPhase("done");
    window.addEventListener("keydown", onKey);
    return () => {
      timers.forEach(window.clearTimeout);
      window.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("shake");
    };
  }, [phase, shown]);

  if (total === 0) return null;

  return (
    <>
      {phase === "smash" &&
        createPortal(
          <div className="sticker-layer" aria-hidden="true" onClick={() => setPhase("done")}>
            {Array.from({ length: shown }, (_, i) => (
              <Sticker key={i} index={i} />
            ))}
          </div>,
          document.body,
        )}
      <section className={`card xqc ${phase === "done" ? "revealed" : "pending"}`} aria-labelledby="xqc-h">
        <div className="xqc-head">
          <img className="xqc-avatar" src="/xqc.png" alt="" aria-hidden="true" />
          <h3 id="xqc-h">
            You prompted like xQc <span className="xqc-num">{xqc.total || total}</span> {(xqc.total || total) === 1 ? "time" : "times"}
          </h3>
        </div>
        <ul className="xqc-list">
          {xqc.hits.map((h) => (
            <li key={h.id}>
              <div className="xqc-phrase">
                <q>{h.phrase}</q> <span className="xqc-count" aria-label={`${h.count} times`}>×{h.count}</span>
              </div>
              <div className="xqc-meaning"><span className="muted">Means:</span> {h.meaning}</div>
              {h.meme && <div className="xqc-meme">{h.meme}</div>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

