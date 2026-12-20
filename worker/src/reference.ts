import type { ReferenceReport } from "../../shared/contract";
import { classifyLink } from "../../shared/tailor";
import { hexToRgb, summarise, type Rgb } from "../../shared/tailor/color";
import { HttpError } from "./http";

export const REFERENCE_LIMITS = { bodyBytes: 2 * 1024, htmlBytes: 600 * 1024, timeoutMs: 6000, redirects: 3, stylesheets: 4, cssBytes: 400 * 1024, cssTimeoutMs: 4000 } as const;

/** Reject hosts that are not ordinary public names: IP literals, localhost, internal suffixes. */
export function publicHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h.includes(".")) return false;
  if (/^[\d.]+$/.test(h) || h.includes(":")) return false;
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|example)$/.test(h)) return false;
  return true;
}

const TECH: [string, RegExp][] = [
  ["gsap", /\bgsap(?:\.min)?\.js|\/gsap@|"gsap"|ScrollTrigger/i],
  ["lenis", /\blenis\b/i],
  ["three", /three(?:\.module)?(?:\.min)?\.js|\/three@|THREE\.WebGLRenderer/],
  ["vanta", /vanta\.\w+(?:\.min)?\.js/i],
  ["webgl", /getContext\(\s*["']webgl2?["']/],
  ["framer", /framerusercontent\.com|data-framer/i],
  ["webflow", /webflow\.(?:com|io|js)|data-wf-page/i],
  ["wix", /static\.wixstatic\.com|wix\.com/i],
  ["shopify", /cdn\.shopify\.com/i],
  ["wordpress", /wp-content|wp-includes/i],
  ["next.js", /\/_next\/static/],
  ["tailwind", /tailwindcss|\b(?:px|py|mt|mb)-\d+\b[^"]*\b(?:text|bg)-\w+-\d{2,3}\b/],
];

function attr(html: string, re: RegExp): string | undefined {
  const m = html.match(re);
  return m?.[1]?.replace(/\s+/g, " ").trim().slice(0, 200) || undefined;
}

function decode(s: string | undefined): string | undefined {
  return s?.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

/**
 * Read a page's source for colours, fonts, libraries and what it is about. No rendering, no scripts run.
 * `css` is the text of the page's linked stylesheets, where most sites keep their real colours and fonts.
 */
export function analyzeHtml(html: string, url: string, css = ""): ReferenceReport {
  const page = html;
  html = css ? `${page}\n${css}` : page;
  const title = decode(attr(html, /<title[^>]*>([^<]{1,300})<\/title>/i) ?? attr(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i));
  const description = decode(attr(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i) ?? attr(html, /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)/i));
  const theme = attr(html, /<meta[^>]+name=["']theme-color["'][^>]+content=["']([^"']+)/i);

  const counts = new Map<string, number>();
  const bump = (hex: string, w = 1) => {
    const rgb = hexToRgb(hex);
    if (!rgb) return;
    const key = `${rgb.r},${rgb.g},${rgb.b}`;
    counts.set(key, (counts.get(key) ?? 0) + w);
  };
  for (const m of html.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b(?![\w-])/gi)) bump(m[1]!);
  // Colours a site names as its brand, or paints surfaces and buttons with, say more than ones buried in borders and shadows.
  for (const m of html.matchAll(/(?:--[\w-]*(?:accent|primary|brand|link|cta|button)[\w-]*|background(?:-color)?)\s*:\s*#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) bump(m[1]!, 3);
  for (const m of html.matchAll(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/gi)) {
    const hex = [m[1], m[2], m[3]].map((v) => Math.min(255, Number(v)).toString(16).padStart(2, "0")).join("");
    bump(hex);
  }
  if (theme) bump(theme, 8);
  const colors: { rgb: Rgb; weight: number }[] = [...counts.entries()].map(([k, weight]) => {
    const [r, g, b] = k.split(",").map(Number) as [number, number, number];
    return { rgb: { r, g, b }, weight };
  });
  const summary = colors.length >= 2 ? summarise(colors) : null;

  const fonts = new Set<string>();
  for (const m of html.matchAll(/fonts\.googleapis\.com\/css2?\?family=([^"'&:]+)/gi)) fonts.add(decodeURIComponent(m[1]!).replace(/\+/g, " "));
  for (const m of html.matchAll(/font-family\s*:\s*["']?([A-Za-z][\w -]{2,40})/gi)) {
    const f = m[1]!.trim();
    if (!/^(?:inherit|initial|sans-serif|serif|monospace|system-ui|var|-apple-system|ui-)/i.test(f)) fonts.add(f);
  }

  const tech = TECH.filter(([, re]) => re.test(html)).map(([name]) => name);
  const out: ReferenceReport = { kind: "url", label: title ?? new URL(url).hostname, url, title, description, tech, fonts: [...fonts].slice(0, 4) };
  if (summary) Object.assign(out, summary);
  out.note = "Measured from the page source, not rendered pixels.";
  return out;
}

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

async function readCapped(res: Response, max: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const room = max - size;
    chunks.push(room < value.byteLength ? value.subarray(0, room) : value);
    size += Math.min(room, value.byteLength);
    if (size >= max) {
      await reader.cancel();
      break;
    }
  }
  const all = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) { all.set(c, o); o += c.byteLength; }
  return new TextDecoder("utf-8").decode(all);
}

export async function readReference(raw: string, fetcher: Fetcher = fetch): Promise<ReferenceReport> {
  const link = classifyLink(raw);
  if (!link) throw new HttpError(400, "That does not look like a web link.");
  if (link.kind === "figma") return { kind: "figma", label: "Figma design", url: link.url, note: "Figma files are read by the Figma MCP server, not fetched here." };

  let url = new URL(link.url);
  for (let hop = 0; hop <= REFERENCE_LIMITS.redirects; hop++) {
    if (!publicHost(url.hostname) || (url.port && url.port !== "80" && url.port !== "443")) throw new HttpError(400, "Only public websites can be read.");
    let res: Response;
    try {
      res = await fetcher(url.toString(), {
        redirect: "manual",
        headers: { accept: "text/html,application/xhtml+xml", "user-agent": "IntentOS-reference-reader/1.0" },
        signal: AbortSignal.timeout(REFERENCE_LIMITS.timeoutMs),
      });
    } catch {
      return unreadable(link.url, link.site, "The site did not answer in time.");
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (!res.ok) return unreadable(link.url, link.site, `The site answered ${res.status}.`);
    if (!/html/i.test(res.headers.get("content-type") ?? "")) return unreadable(link.url, link.site, "The link is not a web page.");
    const html = await readCapped(res, REFERENCE_LIMITS.htmlBytes);
    const report = analyzeHtml(html, link.url, await readStylesheets(html, url, fetcher));
    if (link.site) report.note = `${siteNote(link.site)} ${report.note ?? ""}`.trim();
    return report;
  }
  return unreadable(link.url, link.site, "Too many redirects.");
}

/** Fetch the page's first few linked stylesheets (public hosts only, capped, no redirects followed). Failures are skipped. */
async function readStylesheets(html: string, base: URL, fetcher: Fetcher): Promise<string> {
  const hrefs: string[] = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/rel=["']?[^"'>]*stylesheet/i.test(tag)) continue;
    const href = tag.match(/href=["']([^"']+)["']/i)?.[1] ?? tag.match(/href=([^\s>]+)/i)?.[1];
    if (href) hrefs.push(href.replace(/&amp;/g, "&"));
    if (hrefs.length >= REFERENCE_LIMITS.stylesheets) break;
  }
  const parts = await Promise.all(hrefs.map(async (href) => {
    try {
      const u = new URL(href, base);
      if (u.protocol !== "https:" && u.protocol !== "http:") return "";
      if (!publicHost(u.hostname) || (u.port && u.port !== "80" && u.port !== "443")) return "";
      const res = await fetcher(u.toString(), {
        redirect: "manual",
        headers: { accept: "text/css,*/*;q=0.1", "user-agent": "IntentOS-reference-reader/1.0" },
        signal: AbortSignal.timeout(REFERENCE_LIMITS.cssTimeoutMs),
      });
      if (!res.ok) return "";
      return await readCapped(res, REFERENCE_LIMITS.cssBytes);
    } catch {
      return "";
    }
  }));
  return parts.join("\n");
}

function siteNote(site: string): string {
  return site === "pinterest" || site === "instagram"
    ? `${site[0]!.toUpperCase()}${site.slice(1)} hides most of a pin from automated readers. For an exact colour match, upload a screenshot of it too.`
    : `This is a ${site} shot; study the image itself, not the ${site} page around it.`;
}

function unreadable(url: string, site: string | undefined, why: string): ReferenceReport {
  return {
    kind: "url",
    label: new URL(url).hostname.replace(/^www\./, ""),
    url,
    note: `${why} The coding agent will open it with Playwright instead.${site ? ` ${siteNote(site)}` : ""}`,
  };
}
