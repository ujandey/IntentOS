import { createContext, useContext, useImperativeHandle, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type Ref } from "react";
import { CanvasEngine, type Camera, type CanvasInsets, type FrameOptions } from "./engine";
import "./canvas.css";

export type { Camera, CanvasInsets, FrameOptions } from "./engine";

export interface CanvasHandle {
  /** Glide the camera to frame these node ids (all nodes when omitted). */
  frame(ids?: string[], opts?: FrameOptions): void;
  zoomTo(zoom: number): void;
  zoomBy(factor: number): void;
  panBy(dx: number, dy: number): void;
  getCamera(): Camera;
}

export interface CanvasProps {
  ref?: Ref<CanvasHandle>;
  /** Element id of the canvas viewport (the skip link target). */
  id?: string;
  /** Accessible name of the canvas region. */
  label: string;
  /** Screen areas covered by floating chrome (top bar, prompt dock). Framing keeps nodes clear of them. */
  insets?: CanvasInsets;
  /** Space between nodes in the auto layout, in canvas pixels. Default 56. */
  gap?: number;
  /** Below this viewport width every node is laid out in one column at viewport width. Default 720. */
  compactBelow?: number;
  children: ReactNode;
}

const EngineContext = createContext<CanvasEngine | null>(null);

export function Canvas({ ref, id, label, insets, gap = 56, compactBelow = 720, children }: CanvasProps) {
  const engineRef = useRef<CanvasEngine | null>(null);
  const engine = (engineRef.current ??= new CanvasEngine());
  const viewportRef = useRef<HTMLElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLSpanElement>(null);

  engine.gap = gap;
  engine.compactBelow = compactBelow;

  useLayoutEffect(() => {
    engine.attach(viewportRef.current!, worldRef.current!, gridRef.current, zoomRef.current);
    return () => engine.detach();
  }, [engine]);

  const { top = 0, right = 0, bottom = 0, left = 0 } = insets ?? {};
  engine.insets = { top, right, bottom, left };
  useLayoutEffect(() => {
    engine.insetsChanged();
  }, [engine, top, right, bottom, left]);

  // Nodes register in their own layout effects (children first), so by now the set is current: place them before paint.
  useLayoutEffect(() => {
    engine.layoutIfDirty();
  });

  useImperativeHandle(
    ref,
    () => ({
      frame: (ids, opts) => engine.frame(ids, opts),
      zoomTo: (z) => engine.zoomTo(z),
      zoomBy: (f) => engine.zoomBy(f),
      panBy: (dx, dy) => engine.panBy(dx, dy),
      getCamera: () => engine.getCamera(),
    }),
    [engine],
  );

  return (
    <EngineContext.Provider value={engine}>
      <main ref={viewportRef} id={id} className="canvas" tabIndex={-1} aria-label={label}>
        <div ref={gridRef} className="canvas-grid" aria-hidden="true" />
        <div ref={worldRef} className="canvas-world">
          {children}
        </div>
      </main>
      <div className="canvas-controls" role="group" aria-label="Canvas view">
        <button type="button" className="canvas-btn" aria-label="Zoom out" title="Zoom out (-)" onClick={() => engine.zoomBy(0.8)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9" /></svg>
        </button>
        <button type="button" className="canvas-btn canvas-zoom" aria-label="Reset zoom to 100%" title="Reset zoom (0)" onClick={() => engine.zoomTo(1)}>
          <span ref={zoomRef}>100%</span>
        </button>
        <button type="button" className="canvas-btn" aria-label="Zoom in" title="Zoom in (+)" onClick={() => engine.zoomBy(1.25)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" /></svg>
        </button>
        <span className="canvas-sep" aria-hidden="true" />
        <button type="button" className="canvas-btn canvas-fit" aria-label="Fit all frames in view" title="Fit all (1)" onClick={() => engine.frame(undefined, { fit: "contain" })}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" /></svg>
          <span>Fit</span>
        </button>
      </div>
    </EngineContext.Provider>
  );
}

export interface CanvasNodeProps {
  ref?: Ref<HTMLElement>;
  /** Stable id: used by `frame()` and to remember where the user dragged the node. */
  id: string;
  /** Shown in the frame's title bar (the drag handle) and used as the region's accessible name. */
  title: string;
  /** Auto layout slot: column from the left, then row from the top within the column. */
  col?: number;
  row?: number;
  /** Width in canvas pixels. Ignored on phones, where nodes take the viewport width. */
  width?: number;
  /** Dim the content while it is being recomputed. */
  dim?: boolean;
  /** Order in the entrance stagger. Defaults to col + row. */
  enter?: number;
  tabIndex?: number;
  busy?: boolean;
  className?: string;
  children: ReactNode;
}

export function CanvasNode({ ref, id, title, col = 0, row = 0, width = 560, dim = false, enter, tabIndex, busy, className, children }: CanvasNodeProps) {
  const engine = useContext(EngineContext);
  const elRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const el = elRef.current;
    if (!engine || !el) return;
    engine.register(id, el, col, row);
    return () => engine.unregister(id, el);
  }, [engine, id, col, row]);

  const setRef = (el: HTMLElement | null) => {
    elRef.current = el;
    if (typeof ref === "function") ref(el);
    else if (ref) ref.current = el;
  };

  return (
    <section
      ref={setRef}
      className={`cnode${dim ? " is-dim" : ""}${className ? ` ${className}` : ""}`}
      data-node={id}
      aria-label={title}
      aria-busy={busy}
      tabIndex={tabIndex}
      style={{ "--node-w": `${width}px`, "--node-i": enter ?? col + row } as CSSProperties}
    >
      <div className="cnode-frame">
        <div className="cnode-bar" title="Drag to move. Double-click to put back.">
          <span className="cnode-grip" aria-hidden="true" />
          <span className="cnode-title" aria-hidden="true">{title}</span>
        </div>
        <div className="cnode-body">{children}</div>
      </div>
    </section>
  );
}

