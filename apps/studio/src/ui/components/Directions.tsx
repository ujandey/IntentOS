import { useEffect, useRef, useState } from "react";
import type { Candidate } from "../../shared/directions";
import { Preview } from "./Preview";
import type { Goal } from "@intentos/contracts";

function ScaledPreview({ c, goal }: { c: Candidate; goal: Goal | null }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  const [h, setH] = useState(1600);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const sc = el.clientWidth / 1200;
      setScale(sc);
      setH(Math.ceil(el.clientHeight / sc));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="frame-wrap" ref={wrap}>
      <div style={{ zoom: scale, width: 1200, height: h, position: "absolute", left: 0, top: 0 }}>
        <Preview spec={c.spec} goal={goal} title={`Preview of ${c.direction.name}`} className="dir-frame" thumbnail />
      </div>
    </div>
  );
}

interface Props {
  directions: (Candidate & { note?: string | null })[];
  goal: Goal | null;
  currentId: string | null;
  busy: boolean;
  onUse: (id: string) => void;
}

export function Directions({ directions, goal, currentId, busy, onUse }: Props) {
  const [shown, setShown] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const narrow = typeof window !== "undefined" && window.matchMedia("(max-width: 1100px)").matches;
  return (
    <div>
      <div className="dswitch" role="tablist" aria-label="Directions">
        {directions.map((d, i) => (
          <button
            key={d.direction.id}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            role="tab"
            type="button"
            className="btn small"
            aria-selected={shown === i}
            aria-pressed={shown === i}
            tabIndex={shown === i ? 0 : -1}
            onClick={() => setShown(i)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                const n = (i + (e.key === "ArrowRight" ? 1 : directions.length - 1)) % directions.length;
                setShown(n);
                tabs.current[n]?.focus();
              }
            }}
          >
            {i + 1}. {d.direction.name}
          </button>
        ))}
      </div>
      <div className="directions">
        {directions.map((d, i) => {
          const isShown = i === shown;
          if (narrow && !isShown) return null;
          return (
            <article key={d.direction.id} className={`dcard${isShown ? " shown" : ""}${currentId === d.direction.id ? " current" : ""}`} aria-labelledby={`dh-${d.direction.id}`}>
              <ScaledPreview c={d} goal={goal} />
              <div>
                <span className="num">
                  Direction {i + 1} of {directions.length}
                  {d.note ? <span className="dnote"> · {d.note}</span> : null}
                </span>
                <h3 id={`dh-${d.direction.id}`}>{d.direction.name}</h3>
              </div>
              <p>{d.direction.rationale}</p>
              <div>
                <button type="button" className="btn primary" disabled={busy || currentId === d.direction.id} onClick={() => onUse(d.direction.id)}>
                  {currentId === d.direction.id ? "In use" : currentId ? "Switch to this" : "Use this direction"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
