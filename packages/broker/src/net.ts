import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

export interface NetDeps {
  fetch: typeof fetch;
  lookup: (host: string) => Promise<{ address: string; family: number }[]>;
}

export const realNet: NetDeps = {
  fetch: (...args) => fetch(...args),
  lookup: (host) => dnsLookup(host, { all: true, verbatim: true }),
};

export class UnsafeUrlError extends Error {}

export function redactUrl(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.host}${u.pathname.length > 24 ? u.pathname.slice(0, 24) + "…" : u.pathname}${u.search ? "?[redacted]" : ""}`;
  } catch {
    return "[unparseable url]";
  }
}

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0;
}

function inV4(ip: string, base: string, bits: number): boolean {
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (v4ToInt(ip) & mask) === (v4ToInt(base) & mask);
}

export function isPrivateAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) {
    return [
      ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
      ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
    ].some(([b, n]) => inV4(address, b as string, n as number));
  }
  if (kind === 6) {
    const a = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return a === "::" || a === "::1" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || /^ff/.test(a) || a.startsWith("64:ff9b:") || a.startsWith("2001:db8");
  }
  return true;
}

export function hostAllowed(host: string, allowed: readonly string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, "");
  return allowed.some((s) => h === s || h.endsWith(`.${s}`));
}

export interface DownloadPolicy {
  allowedHosts: readonly string[];
  allowedMime: readonly string[];
  maxBytes: number;
  deadlineMs: number;
  maxRedirects?: number;
}

export async function safeDownload(raw: string, policy: DownloadPolicy, signal: AbortSignal, deps: NetDeps = realNet): Promise<{ bytes: Uint8Array; mediaType: string; hops: number }> {
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(policy.deadlineMs)]);
  let current = raw;
  for (let hop = 0; hop <= (policy.maxRedirects ?? 3); hop++) {
    let url: URL;
    try {
      url = new URL(current);
    } catch {
      throw new UnsafeUrlError("provider returned an unparseable URL");
    }
    if (url.protocol !== "https:") throw new UnsafeUrlError(`refused non-HTTPS URL ${redactUrl(current)}`);
    if (url.username || url.password) throw new UnsafeUrlError("refused URL with embedded credentials");
    if (url.port && url.port !== "443") throw new UnsafeUrlError(`refused non-standard port in ${redactUrl(current)}`);
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host)) throw new UnsafeUrlError(`refused literal IP host ${host}`);
    if (!hostAllowed(host, policy.allowedHosts)) throw new UnsafeUrlError(`refused host ${host}, not a known provider host`);
    const addrs = await deps.lookup(host);
    if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) throw new UnsafeUrlError(`refused ${host}: resolves to a private or reserved address`);
    const res = await deps.fetch(url, { redirect: "manual", signal: deadline, headers: { accept: policy.allowedMime.join(", ") } });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      await res.body?.cancel().catch(() => undefined);
      if (!loc) throw new UnsafeUrlError("redirect without a location");
      current = new URL(loc, url).href;
      continue;
    }
    if (!res.ok) throw new Error(`download failed with HTTP ${res.status} from ${redactUrl(current)}`);
    const mediaType = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!policy.allowedMime.includes(mediaType)) {
      await res.body?.cancel().catch(() => undefined);
      throw new UnsafeUrlError(`refused content type "${mediaType || "none"}"`);
    }
    const declared = Number(res.headers.get("content-length") ?? NaN);
    if (Number.isFinite(declared) && declared > policy.maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      throw new UnsafeUrlError(`refused ${declared} bytes, over the ${policy.maxBytes} byte cap`);
    }
    const chunks: Uint8Array[] = [];
    let total = 0;
    const reader = res.body?.getReader();
    if (!reader) throw new Error("empty response body");
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > policy.maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new UnsafeUrlError(`response exceeded the ${policy.maxBytes} byte cap`);
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      bytes.set(c, off);
      off += c.byteLength;
    }
    return { bytes, mediaType, hops: hop };
  }
  throw new UnsafeUrlError("too many redirects");
}

