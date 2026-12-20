import type { Adapter } from "@intentos/contracts";
import { encodeWav16, parseWav, synthSfx, type SfxKind } from "../wav";
import type { AdapterContext, RegisteredAdapter } from "../types";
import { available, failure, localUsage, manifest, noopCancel, num, storeOutput, str } from "./common";

const KINDS: SfxKind[] = ["shuttle_hit", "whistle"];

export function sfxWavAdapter(ctx: AdapterContext): RegisteredAdapter {
  const m = manifest({
    id: "sfx-wav.procedural",
    provider: "IntentOS procedural synth",
    version: "0.1.0",
    operations: ["audio.sfx_wav"],
    inputTypes: [],
    outputTypes: ["audio/wav"],
    transport: "library",
    license: "original",
    timeoutMs: 3_000,
  });
  const adapter: Adapter = {
    manifest: m,
    probe: async () => available("synthesised in code, no samples"),
    estimate: async () => m.price,
    async execute(req, inputs, signal) {
      const t0 = performance.now();
      signal.throwIfAborted();
      const kind = str(req, "sound", "shuttle_hit") as SfxKind;
      if (!KINDS.includes(kind)) return failure(`unknown sound "${kind}"; choose ${KINDS.join(" or ")}`, performance.now() - t0, false);
      const wav = encodeWav16(synthSfx(kind, 44_100, Math.trunc(num(req, "seed", 7))));
      const art = await storeOutput(ctx.store, m, req, inputs, wav, "audio/wav");
      return { ok: true, artifacts: [art], usage: localUsage(performance.now() - t0), limitations: [] };
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const problems: string[] = [];
      for (const a of result.artifacts) {
        const bytes = await ctx.store.bytes(a.id);
        if (!bytes) {
          problems.push(`missing ${a.id}`);
          continue;
        }
        try {
          const w = parseWav(bytes);
          if (w.durationSec <= 0.05 || w.durationSec > 5) problems.push(`duration ${w.durationSec}s outside 0.05–5 s`);
          if (w.peak < 0.05) problems.push("audio is effectively silent");
          if (w.peak >= 1) problems.push("audio clips");
        } catch (err) {
          problems.push((err as Error).message);
        }
      }
      return { ok: problems.length === 0, problems };
    },
    cancel: noopCancel,
    dispose: async () => undefined,
  };
  return { adapter, lane: "tool" };
}

