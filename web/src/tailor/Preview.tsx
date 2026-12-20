import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Direction, Palette } from "../../../shared/tailor";
import Aurora from "../vendor/reactbits/Aurora";
import BlurText from "../vendor/reactbits/BlurText";
import ScrollVelocity from "../vendor/reactbits/ScrollVelocity";
import ShinyText from "../vendor/reactbits/ShinyText";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/syne";
import "@fontsource/anton";

// Live miniature of each direction: a three-screen page that scrolls itself inside the frame.
// Real type, the brief's own subject as the wordmark and headline, and motion taken from the
// React Bits pieces the direction names. Copy the brief did not give is written as an instruction
// ("Your one-line promise"), never as an invented fact, price, date or review.

type Kind = Direction["preview"];

interface Spec {
  nav: string[];
  kicker: string;
  promise: string;
  cta: string;
  close: string;
}

const SPEC: Record<Kind, Spec> = {
  net: { nav: ["Product", "How it works", "Pricing"], kicker: "Overview", promise: "Your one-line promise: what it does, and for whom.", cta: "Get started", close: "Ready when you are." },
  cosmos: { nav: ["Product", "How it works", "Pricing"], kicker: "Overview", promise: "Your one-line promise: what it does, and for whom.", cta: "Get started", close: "Ready when you are." },
  aurora: { nav: ["Highlights", "Lineup", "Join"], kicker: "Introducing", promise: "A short line about the feeling you want people to leave with.", cta: "Join the waitlist", close: "Be first in." },
  editorial: { nav: ["Story", "Offerings", "Visit"], kicker: "Est. — add your year", promise: "A calm sentence about the place, set large and left alone.", cta: "Plan a visit", close: "Come by." },
  poster: { nav: ["Schedule", "Register"], kicker: "Date · Place", promise: "Add the date and the venue. Nothing else competes with the name.", cta: "Register", close: "Be there." },
  folio: { nav: ["Work", "About", "Contact"], kicker: "Selected work", promise: "Your role in one line, and whether you are taking work.", cta: "See the work", close: "Let's talk." },
  commerce: { nav: ["Shop", "About", "Cart"], kicker: "New in", promise: "What you sell, in the words a regular would use.", cta: "Shop now", close: "Made to be used." },
  topo: { nav: ["Story", "Places", "Enquire"], kicker: "Field notes", promise: "Where this is, and why someone should go.", cta: "Plan a trip", close: "Start the route." },
  terminal: { nav: ["--docs", "--changelog", "--source"], kicker: "[ready]", promise: "what it does, in one line of plain text.", cta: "copy install", close: "exit 0" },
};

const NET_POINTS: [number, number][] = [[8, 20], [22, 8], [36, 26], [52, 12], [68, 30], [84, 10], [94, 34], [14, 48], [30, 56], [48, 44], [62, 58], [80, 50], [92, 62]];

function Net() {
  const lines: [number, number, number, number][] = [];
  NET_POINTS.forEach(([x, y], i) => NET_POINTS.slice(i + 1).forEach(([a, b]) => { if (Math.hypot(x - a, y - b) < 24) lines.push([x, y, a, b]); }));
  return (
    <svg className="tp-layer tp-drift" viewBox="0 0 100 70" preserveAspectRatio="none">
      {lines.map(([x, y, a, b], i) => <line key={i} x1={x} y1={y} x2={a} y2={b} stroke="var(--a)" strokeOpacity="0.38" strokeWidth="0.25" />)}
      {NET_POINTS.map(([x, y], i) => <circle key={i} className="tp-node" style={{ animationDelay: `${(i % 5) * -0.7}s` }} cx={x} cy={y} r="0.8" fill="var(--a)" />)}
    </svg>
  );
}

function Topo() {
  return (
    <>
      {[0, 1, 2].map((layer) => (
        <svg key={layer} className={`tp-layer tp-depth tp-depth-${layer}`} viewBox="0 0 100 70" preserveAspectRatio="none">
          {[0, 1, 2, 3].map((i) => (
            <ellipse key={i} cx={68 - layer * 6} cy={40 + layer * 4} rx={10 + layer * 9 + i * 7} ry={6 + layer * 6 + i * 4.5} fill="none" stroke="var(--a)" strokeOpacity={0.5 - layer * 0.12 - i * 0.05} strokeWidth="0.3" transform={`rotate(${-14 + i * 4} 68 40)`} />
          ))}
        </svg>
      ))}
    </>
  );
}

/** Lines that stand in for text the brief did not supply. */
const Lines = ({ n = 2 }: { n?: number }) => <span className="tp-lines">{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>;

function Feature({ kind, title }: { kind: Kind; title: string }) {
  switch (kind) {
    case "aurora":
      return (
        <div className="tp-bento">
          {["Highlight one", "Highlight two", "Highlight three", "Highlight four"].map((h) => <span key={h} className="tp-rise"><b>{h}</b><Lines /></span>)}
        </div>
      );
    case "editorial":
    case "topo":
      return (
        <div className="tp-story">
          <span className="tp-plate tp-rise"><em>Your photograph</em></span>
          <span className="tp-rise">
            <small>The story</small>
            <b>What makes {title} worth the trip.</b>
            <Lines n={3} />
          </span>
        </div>
      );
    case "poster":
      return (
        <div className="tp-sched">
          {["01", "02", "03", "04"].map((n) => <span key={n} className="tp-rise"><b>{n}</b><i>Session title</i><em>Time</em></span>)}
        </div>
      );
    case "folio":
      return (
        <div className="tp-work">
          {["01", "02", "03", "04", "05", "06"].map((n) => <span key={n} className="tp-rise"><i /><b>{n}</b><em>Project</em></span>)}
        </div>
      );
    case "commerce":
      return (
        <>
          <div className="tp-chips tp-rise">{["All", "New", "Popular", "Gifts"].map((c, i) => <span key={c} data-on={i === 0 ? "" : undefined}>{c}</span>)}</div>
          <div className="tp-shop">
            {[0, 1, 2, 3].map((i) => <span key={i} className="tp-rise"><i /><b>Product name</b><em>Price</em><u>Add</u></span>)}
          </div>
        </>
      );
    case "terminal":
      return (
        <div className="tp-flags">
          {["--feature-one", "--feature-two", "--feature-three", "--feature-four"].map((f) => <span key={f} className="tp-rise"><b>{f}</b><Lines n={1} /></span>)}
        </div>
      );
    default:
      return (
        <div className="tp-steps">
          {["01", "02", "03"].map((n) => <span key={n} className="tp-rise"><b>{n}</b><i>Step {Number(n)}</i><Lines /></span>)}
        </div>
      );
  }
}

export function Preview({ d, title, palette, live = true }: { d: Direction; title: string; palette?: Palette; live?: boolean }) {
  const p = palette ?? d.palette;
  const kind = d.preview;
  const spec = SPEC[kind];
  const t = title || d.name;
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [calm] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

  // Only the look in front, and only while it is on screen, spends frames.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setSeen(Boolean(e?.isIntersecting)), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const run = live && seen && !calm;

  const style = { "--bg": p.bg, "--sf": p.surface, "--tx": p.text, "--mu": p.muted, "--a": p.accent, "--b": p.accent2 } as CSSProperties;
  const headline: ReactNode = run
    ? <BlurText key={t} text={t} className="tp-title" animateBy={kind === "poster" || kind === "terminal" ? "letters" : "words"} direction="bottom" delay={kind === "poster" ? 35 : 90} stepDuration={0.4} distance={18} blur={8} trigger="load" loop loopDelay={6} />
    : <p className="tp-title">{t}</p>;

  return (
    <div ref={ref} className={`tp tp-${kind}`} style={style} data-live={run ? "" : undefined} aria-hidden="true">
      {(kind === "net" || kind === "cosmos") && <Net />}
      {kind === "topo" && <Topo />}
      {kind === "aurora" && <div className="tp-layer"><Aurora colorStops={[p.accent, p.accent2, p.accent]} amplitude={1.1} blend={0.6} speed={0.8} mouseInteraction={false} intro={false} paused={!run} dpr={1} /></div>}
      {kind === "terminal" && <span className="tp-scan" />}

      <div className="tp-page">
        <section className="tp-s tp-s1">
          <div className="tp-nav">
            <b>{t}</b>
            {spec.nav.map((n) => <span key={n}>{n}</span>)}
          </div>
          {kind === "editorial" && <span className="tp-plate tp-hero-plate"><em>Your photograph</em></span>}
          <div className="tp-hero">
            <small className="tp-kicker">{run ? <ShinyText text={spec.kicker} color={p.muted} shineColor={p.text} speed={3} /> : spec.kicker}</small>
            <div className="tp-headline">
              {kind === "terminal" && <span className="tp-prompt">$</span>}
              {headline}
              {kind === "terminal" && <span className="tp-caret" />}
            </div>
            <p className="tp-promise">{spec.promise}</p>
            <span className="tp-cta">{spec.cta}</span>
          </div>
          {kind === "poster" && (
            <div className="tp-ribbon">
              {run
                ? <ScrollVelocity texts={[`${t} · `]} velocity={38} numCopies={8} parallaxClassName="tp-rb" scrollerClassName="tp-rb-row" />
                : <div className="tp-rb"><div className="tp-rb-row"><span>{`${t} · `.repeat(6)}</span></div></div>}
            </div>
          )}
        </section>

        <section className="tp-s tp-s2">
          <small className="tp-kicker tp-rise">{d.sections[1] ?? d.sections[0]}</small>
          <Feature kind={kind} title={t} />
        </section>

        <section className="tp-s tp-s3">
          <p className="tp-close tp-rise">{spec.close}</p>
          <span className="tp-cta tp-rise">{spec.cta}</span>
          <div className="tp-foot"><b>{t}</b><span>Contact</span><span>Privacy</span></div>
        </section>
      </div>
    </div>
  );
}

const STAGES = ["Reading the brief", "Choosing type and colour", "Composing sections"];

/**
 * The frame the looks land in, drawn as a page being put together. The stage names say what the
 * server is working through while the request is out; they are not measured progress, which is
 * why the real elapsed timer sits next to them.
 */
export function BuildSkeleton({ failed = false }: { failed?: boolean }) {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (failed) return;
    const id = window.setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 1400);
    return () => window.clearInterval(id);
  }, [failed]);
  return (
    <div className="tl-build" data-failed={failed ? "" : undefined} aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="tl-build-card" data-front={i === 1 ? "" : undefined}>
          <div className="tl-chrome"><i /><i /><i /><span /></div>
          <div className="tl-build-page" data-stage={failed ? 0 : stage}>
            <span className="sk sk-nav" />
            <span className="sk sk-kicker" />
            <span className="sk sk-title" />
            <span className="sk sk-title short" />
            <span className="sk sk-line" />
            <span className="sk sk-cta" />
            <span className="sk-row"><span className="sk" /><span className="sk" /><span className="sk" /></span>
          </div>
        </div>
      ))}
      {!failed && (
        <ol className="tl-build-steps">
          {STAGES.map((s, i) => <li key={s} data-state={i < stage ? "done" : i === stage ? "now" : "next"}>{s}</li>)}
        </ol>
      )}
    </div>
  );
}

