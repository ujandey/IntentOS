import { useMemo } from "react";
import GradientASCII from "../vendor/reactbits/GradientASCII";

/** Probe once: a fast WebGL2 context, not a software fallback that would cost CPU. */
function hasFastWebGL2(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/**
 * Full-viewport React Bits Gradient ASCII behind everything, fixed under the canvas (never inside
 * the moving world). It runs on the component's own defaults, unchanged: its blue, ice and sky
 * colours, the cursor scramble and the click wave. The app palette in styles.css is taken from it.
 * Only the pixel ratio is capped. A plain CSS glow shows when the GPU is missing or software-only.
 */
export function Backdrop({ mode }: { mode: "entry" | "app" }) {
  const gl = useMemo(hasFastWebGL2, []);
  const dpr = useMemo(() => Math.min(window.devicePixelRatio || 1, 1.5), []);
  return (
    <div className={`backdrop backdrop-${mode}`} aria-hidden="true">
      {gl && <GradientASCII className="backdrop-ascii" dpr={dpr} />}
      <div className="backdrop-scrim" />
    </div>
  );
}

