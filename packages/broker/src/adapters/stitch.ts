import type { Adapter, ExecuteResult, MeasuredUsage, PriceEvidence } from "@intentos/contracts";
import type { Project, Screen } from "@google/stitch-sdk";
import { digestOf } from "../digest";
import { realNet, redactUrl, safeDownload, UnsafeUrlError, type NetDeps } from "../net";
import type { AdapterContext, RegisteredAdapter } from "../types";
import { available, manifest, num, storeOutput, str, unavailable } from "./common";

export const STITCH_SDK_VERSION = "0.3.5";
export const QUARANTINED_HTML = "application/vnd.intentos.quarantined-html";
export const STITCH_HOSTS = ["stitch.googleapis.com", "googleusercontent.com", "storage.googleapis.com"] as const;
const IMAGE_MIME = ["image/png", "image/jpeg", "image/webp"];

export interface StitchScreenRef {
  screenId: string;
  imageUrl: string;
  htmlUrl: string;
}

export interface StitchPort {
  generate(brief: string, signal: AbortSignal): Promise<StitchScreenRef>;
  variants(screenId: string, instructions: string, count: number, signal: AbortSignal): Promise<StitchScreenRef[]>;
  close(): Promise<void>;
}

export interface StitchOptions {
  apiKey?: () => string | undefined;
  port?: (apiKey: string) => Promise<StitchPort>;
  net?: NetDeps;
  allowedHosts?: readonly string[];
}

const PRICE: PriceEvidence = {
  costClass: "unknown",
  amountInr: null,
  source: "The installed @google/stitch-sdk 0.3.5 publishes no machine-readable price or quota.",
  checkedAt: null,
  expiresAt: null,
};

class Ambiguous extends Error {}

function abortable<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Ambiguous("aborted before the provider answered"));
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new Ambiguous("aborted after the request was sent; the provider may still bill it"));
    signal.addEventListener("abort", onAbort, { once: true });
    p.then((v) => (signal.removeEventListener("abort", onAbort), resolve(v)), (e) => (signal.removeEventListener("abort", onAbort), reject(e)));
  });
}

export async function sdkPort(apiKey: string): Promise<StitchPort> {
  const sdk = await import("@google/stitch-sdk");
  const client = new sdk.StitchToolClient({ apiKey, timeout: 120_000 });
  const stitch = new sdk.Stitch(client);
  let project: Project | null = null;
  const toRef = async (screen: Screen): Promise<StitchScreenRef> => ({
    screenId: screen.id,
    imageUrl: await screen.getImage(),
    htmlUrl: await screen.getHtml(),
  });
  const screens = new Map<string, Screen>();
  return {
    async generate(brief, signal) {
      project ??= await abortable(stitch.createProject("IntentOS direction"), signal);
      const screen = await abortable(project.generate(brief, "AGNOSTIC"), signal);
      screens.set(screen.id, screen);
      return abortable(toRef(screen), signal);
    },
    async variants(screenId, instructions, count, signal) {
      const base = screens.get(screenId);
      if (!base) throw new Error("unknown screen");
      const out = await abortable(base.variants(instructions, { variantCount: count }), signal);
      return Promise.all(out.map((s) => abortable(toRef(s), signal)));
    },
    close: () => client.close(),
  };
}

export function stitchAdapter(ctx: AdapterContext, opts: StitchOptions = {}): RegisteredAdapter {
  const m = manifest({
    id: "ui-variants.stitch",
    provider: "Google Stitch (connected, user key)",
    version: STITCH_SDK_VERSION,
    operations: ["ui.variants"],
    inputTypes: [],
    outputTypes: ["image/png", "image/jpeg", "image/webp", QUARANTINED_HTML],
    transport: "authenticated_api",
    offline: false,
    license: "provider-terms",
    attribution: "Generated with Google Stitch",
    authorizationScopes: ["user-owned STITCH_API_KEY on this machine"],
    price: PRICE,
    dataDestinations: ["stitch.googleapis.com"],
    timeoutMs: 180_000,
    fallbackIds: [],
  });
  const key = opts.apiKey ?? (() => process.env.STITCH_API_KEY);
  const makePort = opts.port ?? sdkPort;
  const net = opts.net ?? realNet;
  const hosts = opts.allowedHosts ?? STITCH_HOSTS;
  const settled = new Map<string, Promise<ExecuteResult>>();
  const controllers = new Map<string, AbortController>();
  let port: StitchPort | null = null;

  const adapter: Adapter = {
    manifest: m,
    async probe() {
      if (!key()) return unavailable("no Stitch API key is connected", "Add STITCH_API_KEY to the studio server environment to enable connected UI variants.");
      if (!opts.port) {
        try {
          await import("@google/stitch-sdk");
        } catch {
          return unavailable("@google/stitch-sdk is not installed");
        }
      }
      return available("Stitch key present; price unknown");
    },
    estimate: async () => PRICE,
    async execute(req, inputs, outer) {
      const brief = str(req, "brief", "").trim();
      const idem = digestOf({ brief, variants: req.constraints.variants ?? 0, instructions: req.constraints.instructions ?? "" });
      const prior = settled.get(idem);
      if (prior) {
        const r = await prior;
        return r.ok ? { ...r, usage: { ...r.usage, remoteRequests: 0, modelRequests: 0, feeInr: 0 }, limitations: [...r.limitations, "Reused the earlier Stitch result; no second request was sent."] } : r;
      }
      const controller = new AbortController();
      controllers.set(req.id, controller);
      const signal = AbortSignal.any([outer, controller.signal]);
      const work = (async (): Promise<ExecuteResult> => {
        const t0 = performance.now();
        const usage: MeasuredUsage = { wallMs: 0, modelRequests: 0, remoteRequests: 0, feeInr: null, tokensIn: null, tokensOut: null };
        const done = (): MeasuredUsage => ({ ...usage, wallMs: Math.round(performance.now() - t0) });
        if (!brief) return { ok: false, error: "an approved brief is required", usage: done(), retryable: false, ambiguousBilling: false };
        const apiKey = key();
        if (!apiKey) return { ok: false, error: "Stitch key was disconnected", usage: done(), retryable: false, ambiguousBilling: false };
        try {
          port ??= await makePort(apiKey);
          usage.remoteRequests++;
          usage.modelRequests++;
          const first = await port.generate(brief, signal);
          const refs = [first];
          const count = Math.max(0, Math.min(2, Math.trunc(num(req, "variants", 0))));
          if (count > 0) {
            usage.remoteRequests++;
            usage.modelRequests++;
            refs.push(...(await port.variants(first.screenId, str(req, "instructions", "Explore different layouts"), count, signal)));
          }
          const artifacts = [];
          for (const ref of refs) {
            usage.remoteRequests++;
            const img = await safeDownload(ref.imageUrl, { allowedHosts: hosts, allowedMime: IMAGE_MIME, maxBytes: 5 * 1024 * 1024, deadlineMs: 30_000 }, signal, net);
            artifacts.push(await storeOutput(ctx.store, m, req, inputs, img.bytes, img.mediaType));
            usage.remoteRequests++;
            const html = await safeDownload(ref.htmlUrl, { allowedHosts: hosts, allowedMime: ["text/html"], maxBytes: 2 * 1024 * 1024, deadlineMs: 30_000 }, signal, net);
            artifacts.push(await storeOutput(ctx.store, m, req, inputs, html.bytes, QUARANTINED_HTML));
          }
          return {
            ok: true,
            artifacts,
            usage: done(),
            limitations: [
              "Stitch price is unknown; IntentOS cannot see any charge, so the fee is recorded as unknown.",
              "Stitch HTML is stored as quarantined data and is never run or shown as a live page.",
              "Stitch output is under the provider's terms and is not marked redistributable.",
            ],
          };
        } catch (err) {
          const ambiguous = err instanceof Ambiguous || (signal.aborted && usage.modelRequests > 0);
          const message = err instanceof UnsafeUrlError ? err.message : `Stitch call failed: ${redactMessage((err as Error).message)}`;
          return { ok: false, error: message, usage: done(), retryable: !ambiguous && !(err instanceof UnsafeUrlError), ambiguousBilling: ambiguous };
        } finally {
          controllers.delete(req.id);
        }
      })();
      settled.set(idem, work);
      const result = await work;
      if (!result.ok && !result.ambiguousBilling) settled.delete(idem);
      return result;
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const problems: string[] = [];
      for (const a of result.artifacts) {
        if (a.mediaType === "text/html") problems.push("Stitch HTML must be quarantined");
        if (a.mediaType.startsWith("image/")) {
          const head = (await ctx.store.bytes(a.id))?.subarray(0, 4) ?? new Uint8Array();
          const png = head[0] === 0x89 && head[1] === 0x50;
          const jpg = head[0] === 0xff && head[1] === 0xd8;
          const webp = head[0] === 0x52 && head[1] === 0x49;
          if (!png && !jpg && !webp) problems.push(`${a.id} is not a decodable image signature`);
        }
      }
      return { ok: problems.length === 0, problems };
    },
    async cancel(id) {
      controllers.get(id)?.abort(new Error("cancelled"));
    },
    async dispose() {
      await port?.close().catch(() => undefined);
      port = null;
      settled.clear();
    },
  };
  return { adapter, lane: "model" };
}

function redactMessage(text: string): string {
  return text.replace(/https?:\/\/\S+/g, (u) => redactUrl(u)).replace(/(key|token)=[^&\s]+/gi, "$1=[redacted]").slice(0, 300);
}

