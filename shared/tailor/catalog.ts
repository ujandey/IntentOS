// Curated knowledge from the design/motion/QA sources IntentOS tailors with.
// Facts (install commands, component names, URLs) were read from each project's
// README on 2026-12-20. Update this file, not the prompt builder, when they change.

export type SourceId = "taste" | "reactbits" | "emil" | "impeccable" | "playwright" | "lenis" | "gsap" | "vanta" | "figma";

export interface Source {
  id: SourceId;
  name: string;
  repo: string;
  /** What the agent uses it for, one line. */
  role: string;
  /** Shell commands to install, in order. */
  install: string[];
  /** One-time setup that is not a shell command. */
  setup?: string;
}

export const SOURCES: Record<SourceId, Source> = {
  taste: {
    id: "taste",
    name: "Taste Skill (design-taste-frontend)",
    repo: "https://github.com/Leonxlnx/taste-skill",
    role: "Picks layout, writes real copy, inspects supplied images/fonts, checks the page in a browser.",
    install: ["npx skills add https://github.com/Leonxlnx/taste-skill --skill design-taste-frontend"],
  },
  reactbits: {
    id: "reactbits",
    name: "React Bits",
    repo: "https://github.com/DavidHDev/react-bits",
    role: "Animated React components and backgrounds, installed per component (TS + Tailwind flavour).",
    install: [],
    setup: 'Run `npx shadcn@latest init` if there is no components.json, then add `"registries": { "@react-bits": "https://reactbits.dev/r/{name}.json" }` to it.',
  },
  emil: {
    id: "emil",
    name: "Emil Kowalski skills",
    repo: "https://github.com/emilkowalski/skills",
    role: "Animation and interface craft rules: easing, duration, choreography, mobile feel, breaking the UI.",
    install: ["npx skills@latest add emilkowalski/skills"],
  },
  impeccable: {
    id: "impeccable",
    name: "Impeccable",
    repo: "https://github.com/pbakaus/impeccable",
    role: "Anti-slop design rules, critique (UX score) and audit (a11y, perf, responsive) with P0-P3 findings.",
    install: ["npx impeccable install"],
    setup: "Reload the agent after installing so the /impeccable commands load.",
  },
  playwright: {
    id: "playwright",
    name: "Playwright MCP",
    repo: "https://github.com/microsoft/playwright-mcp",
    role: "Lets the agent open the site, screenshot it, click through it and read console errors.",
    install: ["claude mcp add playwright -- npx @playwright/mcp@latest --headless --isolated"],
  },
  lenis: {
    id: "lenis",
    name: "Lenis",
    repo: "https://github.com/darkroomengineering/lenis",
    role: "Smooth scroll that drives GSAP ScrollTrigger off one loop and honours reduced motion.",
    install: ["npm i lenis"],
  },
  gsap: {
    id: "gsap",
    name: "GSAP skills",
    repo: "https://github.com/greensock/gsap-skills",
    role: "Correct GSAP: timelines, ScrollTrigger, SplitText, useGSAP cleanup, performance.",
    install: ["npx skills add https://github.com/greensock/gsap-skills", "npm i gsap @gsap/react"],
  },
  vanta: {
    id: "vanta",
    name: "Vanta JS",
    repo: "https://github.com/tengbao/vanta",
    role: "One-element 3D animated backgrounds (three.js r134 / p5).",
    install: ["npm i vanta three@0.134.0"],
  },
  figma: {
    id: "figma",
    name: "Figma MCP (remote)",
    repo: "https://developers.figma.com/docs/figma-mcp-server/",
    role: "Reads real frames, variables and screenshots from the user's Figma file.",
    install: ["claude mcp add --transport http figma https://mcp.figma.com/mcp"],
    setup: "In Claude Code: /mcp > figma > Authenticate; a browser tab opens and the account owner clicks Allow access.",
  },
};

export interface Piece {
  source: SourceId;
  /** Component, effect or sub-skill name exactly as the source spells it. */
  name: string;
  url: string;
  /** Where and how to use it on this site. */
  use: string;
  /** Install line, if it is not covered by the source-level install. */
  install?: string;
  /** Framework-free equivalent when the project is not React. */
  vanilla?: string;
}

export type PreviewKind = "net" | "aurora" | "editorial" | "poster" | "folio" | "commerce" | "topo" | "terminal" | "cosmos";

export interface Direction {
  id: string;
  name: string;
  /** Plain-words vibe shown to the user. No library names. */
  vibe: string;
  /** Request words that point at this direction. */
  fits: string[];
  mood: "dark" | "light";
  energy: "calm" | "lively" | "loud";
  /** Uses WebGL / heavy canvas. Penalised for "simple", "fast", "low-end" requests. */
  heavy: boolean;
  /** Hue family for matching a reference image: degrees 0-360 of the accent. */
  hue: number;
  palette: { bg: string; surface: string; text: string; muted: string; accent: string; accent2: string };
  type: { display: string; body: string; note: string };
  sections: string[];
  pieces: Piece[];
  motion: string[];
  preview: PreviewKind;
}

const rb = (cat: "backgrounds" | "text-animations" | "components" | "animations", name: string) => {
  const slug = name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/([A-Z])([A-Z][a-z])/g, "$1-$2").toLowerCase();
  return { url: `https://reactbits.dev/${cat}/${slug}`, install: `npx shadcn@latest add @react-bits/${name}-TS-TW` };
};

const piece = (cat: Parameters<typeof rb>[0], name: string, use: string, vanilla?: string): Piece => ({ source: "reactbits", name, ...rb(cat, name), use, vanilla });
const vanta = (effect: string, use: string): Piece => ({ source: "vanta", name: `VANTA.${effect}`, url: `https://www.vantajs.com/?effect=${effect.toLowerCase()}`, use, install: `import ${effect} from "vanta/dist/vanta.${effect.toLowerCase()}.min"` });

export const DIRECTIONS: Direction[] = [
  {
    id: "midnight-signal",
    name: "Midnight Signal",
    vibe: "Dark, precise and techy. A living network behind a sharp headline that types itself in.",
    fits: ["saas", "startup", "ai", "app", "software", "platform", "tech", "product", "api", "developer", "data", "cloud", "fintech", "crypto", "web3", "launch", "dashboard", "tool", "automation", "agent", "night", "dark", "futuristic", "modern", "sleek"],
    mood: "dark", energy: "lively", heavy: true, hue: 190,
    palette: { bg: "#07090f", surface: "#0f1420", text: "#eef3ff", muted: "#8b95ab", accent: "#38e1ff", accent2: "#7c8cff" },
    type: { display: "Space Grotesk 600", body: "Inter Tight 400", note: "Tight tracking (-0.03em) on display, mono numerals for stats." },
    sections: ["Hero with one-line promise + primary CTA", "Logo/proof strip", "3 feature spotlights", "Pinned 'how it works' in 3 steps", "Pricing or signup", "Footer"],
    pieces: [
      vanta("NET", "Hero background only. color 0x38e1ff, backgroundColor 0x07090f, points 9, maxDistance 22, spacing 18. Destroy on unmount; replace with a static radial gradient under 768px and when prefers-reduced-motion."),
      piece("text-animations", "SplitText", "Hero headline, split by words, 40ms stagger, ease-out, runs once.", "GSAP SplitText plugin (free) with the same stagger"),
      piece("components", "SpotlightCard", "The 3 feature cards; spotlight colour = accent at 18% alpha.", "CSS radial-gradient following a --x/--y custom property set on pointermove"),
      piece("text-animations", "CountUp", "Proof numbers (users, uptime). Trigger when 50% in view.", "GSAP tween on a {val} object with snap: 1"),
    ],
    motion: ["Pin the 'how it works' section with ScrollTrigger (scrub: true, end: '+=150%'); step 2 and 3 cross-fade in.", "Buttons: scale 0.97 on press, 120ms ease-out."],
    preview: "net",
  },
  {
    id: "aurora-glass",
    name: "Aurora Glass",
    vibe: "Dreamy colour light drifting behind frosted glass panels. Soft, modern, a little magical.",
    fits: ["creative", "launch", "music", "artist", "album", "beauty", "wellness", "meditation", "yoga", "app", "event", "community", "newsletter", "waitlist", "dreamy", "colorful", "colourful", "glass", "gradient", "soft", "aesthetic", "vibe", "pastel", "cool"],
    mood: "dark", energy: "calm", heavy: true, hue: 285,
    palette: { bg: "#0b0714", surface: "rgba(255,255,255,0.06)", text: "#f6f1ff", muted: "#b8aed0", accent: "#b06bff", accent2: "#3ee6c4" },
    type: { display: "Clash Display 600 (or Syne 700 from Google Fonts)", body: "Manrope 400", note: "Large, airy display sizes (clamp 3rem-7rem); body 18px." },
    sections: ["Full-height hero with waitlist/primary action", "Bento grid of 4-6 highlights", "Testimonials or lineup", "Final CTA over the aurora", "Footer"],
    pieces: [
      piece("backgrounds", "Aurora", "Fixed full-page background. colorStops = [accent, accent2, accent]; amplitude 1.0; blend 0.5.", "CSS: three blurred radial gradients animated with @keyframes on transform"),
      piece("components", "GlassSurface", "Sticky nav pill and the hero card.", "backdrop-filter: blur(16px) saturate(140%) with a 1px rgba(255,255,255,.12) border"),
      piece("text-animations", "BlurText", "Hero headline, animate by words, direction top.", "GSAP from {filter:'blur(12px)', autoAlpha:0, y:12} stagger 0.05"),
      piece("components", "MagicBento", "Highlights grid; disable particles on touch devices.", "CSS grid with hover border glow"),
    ],
    motion: ["Lenis smooth scroll, lerp 0.1.", "Sections fade-up 16px on enter, 500ms, ease-out, once."],
    preview: "aurora",
  },
  {
    id: "editorial-calm",
    name: "Editorial Calm",
    vibe: "Like a beautiful magazine. Big photography, elegant serif type, lots of air, quiet motion.",
    fits: ["restaurant", "cafe", "café", "bakery", "hotel", "guesthouse", "bnb", "villa", "wedding", "blog", "magazine", "journal", "writer", "author", "book", "poetry", "museum", "gallery", "interior", "architecture", "elegant", "minimal", "minimalist", "luxury", "classy", "calm", "clean", "simple", "timeless", "tea", "wine", "florist"],
    mood: "light", energy: "calm", heavy: false, hue: 25,
    palette: { bg: "#f7f3ec", surface: "#efe8dc", text: "#1d1a16", muted: "#6f675c", accent: "#b4532a", accent2: "#2f4a3a" },
    type: { display: "Fraunces 500 (optical size on)", body: "Instrument Sans 400", note: "Serif display at 64-120px, small caps labels, max 68ch measure." },
    sections: ["Full-bleed photo hero with a short title", "Intro paragraph in large serif", "Alternating image/text story blocks", "Menu / rooms / offerings list", "Visit: hours, map link, booking", "Footer"],
    pieces: [
      { source: "taste", name: "style selector + look.mjs", url: SOURCES.taste.repo, use: "Run the style selector with the brief and --media photo; inspect the user's photos with look.mjs before cropping any hero." },
      piece("text-animations", "ScrollReveal", "The large intro paragraph only: words go from 15% to 100% opacity as it scrolls.", "GSAP ScrollTrigger scrub on split words' opacity"),
      piece("animations", "FadeContent", "Story images: fade + 8px rise once.", "IntersectionObserver adding a class"),
    ],
    motion: ["Lenis smooth scroll, lerp 0.08 (slightly heavier, editorial feel).", "Hero image: subtle ScrollTrigger parallax yPercent -8 scrub; nothing else moves on its own.", "No WebGL. No cursor effects."],
    preview: "editorial",
  },
  {
    id: "kinetic-poster",
    name: "Kinetic Poster",
    vibe: "Loud and bold like a gig poster. Huge type, marquee ribbons, numbers that count up.",
    fits: ["tournament", "sports", "match", "league", "festival", "concert", "gig", "party", "club", "hackathon", "fest", "college", "campus", "gym", "fitness", "race", "marathon", "event", "conference", "bold", "loud", "energetic", "hype", "fun", "street", "poster", "badminton", "football", "cricket"],
    mood: "light", energy: "loud", heavy: false, hue: 12,
    palette: { bg: "#f2efe6", surface: "#111111", text: "#111111", muted: "#5a5750", accent: "#ff4a1c", accent2: "#1f3dff" },
    type: { display: "Anton 400 or Archivo Black (uppercase)", body: "Archivo 400", note: "Display at 12-18vw, line-height 0.85; numbers tabular." },
    sections: ["Poster hero: name, date, place, one CTA", "Marquee ribbon", "Schedule / fixtures pinned list", "Big stats counters", "Register / RSVP", "Footer"],
    pieces: [
      piece("text-animations", "ScrollVelocity", "Two marquee ribbons (accent and accent2) between sections; velocity 60.", "GSAP xPercent loop with ScrollTrigger direction flip"),
      piece("text-animations", "TextPressure", "Hero title on desktop only (pointer: fine); plain heavy type on touch.", "Static variable-font weight 900"),
      piece("text-animations", "CountUp", "Stats: teams, players, prize, days left.", "GSAP tween with snap"),
    ],
    motion: ["GSAP ScrollTrigger: schedule rows slide in from x:-40 stagger 0.06 once.", "Lenis with lerp 0.12 (snappy).", "CTA button: hard 4px offset shadow that collapses on press (transform, 90ms)."],
    preview: "poster",
  },
  {
    id: "studio-folio",
    name: "Studio Folio",
    vibe: "A gallery for your work. Curated grid, tilting cards, smooth hover reveals, a custom cursor.",
    fits: ["portfolio", "designer", "photographer", "photography", "artist", "illustrator", "agency", "studio", "freelance", "freelancer", "resume", "cv", "personal", "showcase", "work", "projects", "architect", "filmmaker", "videographer", "creative"],
    mood: "light", energy: "lively", heavy: false, hue: 45,
    palette: { bg: "#fbfaf7", surface: "#ffffff", text: "#151515", muted: "#77736b", accent: "#e8b021", accent2: "#151515" },
    type: { display: "PP Neue Montreal (or Inter Display 500)", body: "Inter 400", note: "Name set large; project titles small caps with index numbers 01, 02." },
    sections: ["Name + one-line role + availability", "Selected work grid (6-9)", "Project detail pages or modal", "About + clients", "Contact"],
    pieces: [
      piece("components", "Masonry", "Selected work grid with real image aspect ratios; lazy-load.", "CSS columns with break-inside: avoid"),
      piece("components", "TiltedCard", "Hover on each project card, max tilt 8deg, desktop only.", "CSS perspective + pointermove transform"),
      piece("animations", "TargetCursor", "Desktop only, only over the work grid; hidden for touch and reduced motion.", "Skip"),
      { source: "gsap", name: "Flip plugin", url: SOURCES.gsap.repo, use: "Grid card -> project detail morph (Flip.getState / Flip.from, 0.6s power2.inOut)." },
    ],
    motion: ["Lenis smooth scroll, lerp 0.1.", "Image reveal: clip-path inset 100% -> 0 over 700ms ease-out on first view."],
    preview: "folio",
  },
  {
    id: "soft-commerce",
    name: "Soft Commerce",
    vibe: "Clean, friendly shop. Products first, gentle hover lift, quick add-to-cart that feels good.",
    fits: ["shop", "store", "ecommerce", "e-commerce", "sell", "selling", "buy", "products", "product", "cart", "order", "brand", "fashion", "clothing", "skincare", "cosmetics", "jewellery", "jewelry", "handmade", "crafts", "pottery", "candles", "boutique", "dukaan", "dukan", "catalogue", "catalog", "menu", "bakery", "delivery"],
    mood: "light", energy: "lively", heavy: false, hue: 150,
    palette: { bg: "#fafaf8", surface: "#ffffff", text: "#1a1c1a", muted: "#6b706b", accent: "#1f7a55", accent2: "#f2b84b" },
    type: { display: "General Sans 600 (or Plus Jakarta Sans 700)", body: "Plus Jakarta Sans 400", note: "Prices tabular-nums, product names 18-20px semibold." },
    sections: ["Hero with hero product + shop CTA", "Category chips", "Product grid with price and quick add", "Why us / reviews", "Cart drawer", "Footer with contact"],
    pieces: [
      piece("components", "SpotlightCard", "Product cards, very subtle (accent at 8%); lift 2px on hover.", "Shadow + translateY(-2px) on hover"),
      piece("animations", "ClickSpark", "Only on 'Add to cart'. 6 sparks, accent colour.", "Skip; use a 150ms scale pulse"),
      { source: "emil", name: "ask-sonner", url: "https://sonner.emilkowal.ski", use: "Use Sonner toasts for add-to-cart and errors (npm i sonner)." },
      { source: "emil", name: "mobile-native", url: "https://aiforui.dev/skills/mobile-native", use: "Fix tap highlight, 100vh, input zoom, safe areas on the cart drawer." },
    ],
    motion: ["No smooth-scroll hijack on product pages (native scroll for shoppers); Lenis only on the landing page.", "Cart drawer: slide x 100% -> 0, 280ms, cubic-bezier(0.32,0.72,0,1)."],
    preview: "commerce",
  },
  {
    id: "living-topography",
    name: "Living Topography",
    vibe: "Earthy and organic. Drifting fog or contour lines, layered parallax like walking into a landscape.",
    fits: ["travel", "tour", "trek", "trekking", "hiking", "nature", "outdoor", "adventure", "eco", "climate", "sustainable", "farm", "organic", "garden", "tea", "coffee", "estate", "resort", "retreat", "camping", "mountain", "mountains", "forest", "ocean", "beach", "parallax", "earthy", "green"],
    mood: "light", energy: "calm", heavy: true, hue: 95,
    palette: { bg: "#eef0e6", surface: "#e2e6d6", text: "#1c2418", muted: "#5d6852", accent: "#3f6b2a", accent2: "#c7782f" },
    type: { display: "Gambarino or Cormorant 600", body: "Satoshi / Work Sans 400", note: "Mixed serif display with sans body; generous leading." },
    sections: ["Layered parallax hero (3 depth layers)", "Story / mission", "Places or experiences cards", "Map or itinerary timeline", "Book / enquire", "Footer"],
    pieces: [
      vanta("FOG", "Hero only. highlightColor 0xc7782f, midtoneColor 0x9fb48a, lowlightColor 0x3f6b2a, baseColor 0xeef0e6, speed 0.6. Static image fallback on mobile/reduced motion."),
      piece("backgrounds", "Topography", "Alternative to FOG for the itinerary section background at 30% opacity.", "SVG contour pattern"),
    ],
    motion: ["Parallax: 3 layers with ScrollTrigger scrub, yPercent -10 / -25 / -40 (far layers move slower).", "Lenis lerp 0.08.", "Itinerary timeline line draws with scaleY scrub."],
    preview: "topo",
  },
  {
    id: "terminal-pulse",
    name: "Terminal Pulse",
    vibe: "Hacker-retro. Glowing terminal text that decrypts itself, glitch accents, scanlines.",
    fits: ["hacker", "hacking", "cyber", "cybersecurity", "security", "gaming", "game", "esports", "cli", "terminal", "devtool", "open source", "github", "retro", "pixel", "8-bit", "arcade", "ctf", "linux", "matrix", "glitch", "nerd", "coder"],
    mood: "dark", energy: "loud", heavy: true, hue: 135,
    palette: { bg: "#050805", surface: "#0b120b", text: "#d7ffd9", muted: "#6f9a72", accent: "#39ff6a", accent2: "#ffcc00" },
    type: { display: "JetBrains Mono 800", body: "JetBrains Mono 400 / IBM Plex Mono", note: "All mono; uppercase labels with [brackets]." },
    sections: ["Terminal hero with a blinking prompt and install command", "Features as `--flags`", "Live demo / code block", "Leaderboard or changelog", "CTA + footer"],
    pieces: [
      piece("backgrounds", "FaultyTerminal", "Hero background, low opacity (0.35), tint accent; pause when off-screen.", "CSS scanlines (repeating-linear-gradient) + noise"),
      piece("text-animations", "DecryptedText", "Section titles reveal on view, speed 40, sequential.", "GSAP ScrambleText plugin (free)"),
      piece("text-animations", "GlitchText", "Logo/brand word only. Never on body text.", "CSS clip-path glitch keyframes"),
    ],
    motion: ["Copy-to-clipboard on the install command with a 'copied' state.", "Cursor blink 1s steps(1)."],
    preview: "terminal",
  },
  {
    id: "particle-cosmos",
    name: "Particle Cosmos",
    vibe: "Deep-space and wonder. A slowly turning globe of light, star fields, calm reveals.",
    fits: ["space", "astronomy", "science", "research", "lab", "university", "education", "school", "course", "physics", "conference", "symposium", "nonprofit", "ngo", "global", "world", "network", "climate data", "quantum", "rocket", "stars", "galaxy", "cosmic", "universe"],
    mood: "dark", energy: "calm", heavy: true, hue: 220,
    palette: { bg: "#03040c", surface: "#0b0e1e", text: "#e9ecff", muted: "#8f96bd", accent: "#6aa8ff", accent2: "#ffb86b" },
    type: { display: "Syne 700 or Unbounded 600", body: "IBM Plex Sans 400", note: "Wide display face; data labels in Plex Mono." },
    sections: ["Hero over globe with mission line", "Key numbers", "Programs / research areas", "Timeline or schedule", "People / speakers", "Join / apply + footer"],
    pieces: [
      vanta("GLOBE", "Hero background. color 0x6aa8ff, color2 0xffb86b, backgroundColor 0x03040c, size 1.1. Mobile/reduced motion: static star-field image."),
      piece("backgrounds", "Galaxy", "Alternative full-page star field if the globe is too busy; density 0.6, twinkle on.", "Canvas starfield or static image"),
      piece("text-animations", "ScrollFloat", "Section headings float in letter by letter on scroll.", "GSAP SplitText chars with ScrollTrigger"),
    ],
    motion: ["Lenis lerp 0.09.", "Numbers CountUp once; nothing autoplays below the hero."],
    preview: "cosmos",
  },
];

/** Emil sub-skills and when each earns its place. */
export const EMIL_SKILLS: { name: string; when: RegExp | "always"; use: string }[] = [
  { name: "emil-design-eng", when: "always", use: "Base rules for every animation: ease-out for enters, 150-300ms for UI, animate transform/opacity only." },
  { name: "choreograph", when: "always", use: "Decide what leads/follows in the hero entrance; one lead element, the rest follows within 300ms." },
  { name: "mobile-native", when: "always", use: "Tap highlight, 100vh/dvh, input zoom, safe areas, hover only on (hover: hover)." },
  { name: "gestures", when: /carousel|slider|swipe|drag|gallery|sheet/i, use: "Carousels/sheets track the finger 1:1 and keep release velocity." },
  { name: "break-ui", when: /shop|store|product|cart|form|signup|sign up|register|rsvp|booking|book|dashboard|list/i, use: "Feed worst-case data: long names, empty lists, huge counts, long prices." },
  { name: "fix-layout-shift", when: /photo|image|gallery|portfolio|product|menu/i, use: "Reserve image space (width/height or aspect-ratio); CLS < 0.05 at mobile and desktop." },
  { name: "animation-performance", when: "always", use: "Run last on anything that animates continuously (backgrounds, marquees)." },
];

