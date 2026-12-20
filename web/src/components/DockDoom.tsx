import { useState } from "react";
import "./dockDoom.css";

const FLAKES = Array.from({ length: 16 }, (_, i) => ({
  left: `${(i * 61 + 7) % 100}%`,
  size: 2 + (i % 3),
  delay: `${-((i * 1.37) % 9).toFixed(2)}s`,
  duration: `${(7 + (i % 5) * 1.3).toFixed(1)}s`,
  drift: `${(i % 2 ? 1 : -1) * (6 + (i % 4) * 4)}px`,
}));

/**
 * Seasonal decoration on the composer: snow settled along the dock's top edge, a little falling
 * snow, and Doctor Doom in a Santa hat sitting in a snowdrift, fishing off the side. Purely
 * decorative: hidden from assistive tech, never takes pointer input, still under reduced motion.
 */
export function DockDoom() {
  const [broken, setBroken] = useState(false);
  return (
    <div className="dock-xmas" aria-hidden="true">
      <div className="dock-flakes">
        {FLAKES.map((f, i) => (
          <span key={i} style={{ left: f.left, width: f.size, height: f.size, animationDelay: f.delay, animationDuration: f.duration, ["--drift" as string]: f.drift }} />
        ))}
      </div>

      <svg className="dock-snow" viewBox="0 0 760 22" preserveAspectRatio="none">
        <path d="M0 22 C0 12 10 9 26 10 C44 2 78 3 96 9 C130 5 150 12 186 10 C214 3 252 4 280 9 C318 12 340 5 378 8 C410 2 452 4 474 10 C510 12 536 6 566 8 C596 2 640 3 664 9 C700 6 732 8 744 11 C756 12 760 16 760 22 Z" />
      </svg>

      {!broken && (
        <div className="dock-doom">
          <img className="dock-doom-img" src="/doom.png" alt="" draggable={false} onError={() => setBroken(true)} />
          <svg className="dock-doom-art" viewBox="0 0 230 150">
            {/* rod, held in his raised fist */}
            <path className="dock-doom-rod" d="M48 50 L204 4" />
            <circle cx="74" cy="42.5" r="4.5" className="dock-doom-reel" />
            {/* Santa hat on the hood */}
            <g transform="translate(46 51) rotate(-8) scale(0.5)">
              <path d="M-17 0 C-13 -22 6 -30 24 -18 C16 -18 13 -8 17 0 Z" fill="#d42a2a" />
              <path d="M-17 0 C-13 -22 6 -30 24 -18" fill="none" stroke="#8f1616" strokeWidth="1" />
              <rect x="-20" y="-3" width="40" height="8" rx="4" fill="#fff" />
              <circle cx="26" cy="-17" r="5" fill="#fff" />
            </g>
            {/* snowdrift he sits in: covers the cropped legs */}
            <path className="dock-doom-drift" d="M-16 116 C-12 106 4 101 22 103 C34 97 58 97 70 103 C88 101 104 106 108 116 Z" />
          </svg>
          <div className="dock-doom-line">
            <svg viewBox="0 0 24 34" className="dock-doom-bait">
              <path d="M12 0 V8" stroke="#dfe8ff" strokeWidth="1" />
              <rect x="9" y="7" width="6" height="4" rx="1" fill="#e8c35a" />
              <circle cx="12" cy="21" r="10" fill="#d42a2a" />
              <path d="M5 17 C9 20 15 20 19 17" stroke="#fff" strokeWidth="1.6" fill="none" opacity="0.85" />
              <circle cx="8.5" cy="17" r="2" fill="#fff" opacity="0.5" />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}

