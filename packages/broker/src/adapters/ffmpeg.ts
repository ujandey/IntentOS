import { execFile } from "node:child_process";
import { access, constants, readFile, stat, statfs } from "node:fs/promises";
import path from "node:path";
import type { Adapter, Artifact, CapabilityRequest, ProbeResult } from "@intentos/contracts";
import type { AdapterContext, RegisteredAdapter } from "../types";
import { available, failure, localUsage, manifest, num, storeOutput, str, unavailable } from "./common";

export const DEFAULT_BIN_DIRS = process.platform === "win32" ? [path.join(process.env.ProgramFiles ?? "C:\\Program Files", "ffmpeg", "bin")] : ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];
const ALLOWED_CONTAINERS = new Set(["mov", "mp4", "m4a", "3gp", "3g2", "mj2", "matroska", "webm"]);
const ALLOWED_VIDEO = new Set(["h264", "hevc", "vp8", "vp9", "av1", "mpeg4"]);
const ALLOWED_AUDIO = new Set(["aac", "mp3", "opus", "vorbis", "pcm_s16le"]);
const MAX_INPUT_BYTES = 500 * 1024 * 1024;
const MAX_INPUT_SECONDS = 10 * 60;
const MAX_OUTPUT_SECONDS = 3 * 60;
const ASPECTS: Record<string, [number, number] | null> = { original: null, "9:16": [720, 1280], "1:1": [1080, 1080], "16:9": [1280, 720] };

export interface FfmpegOptions {
  binDirs?: string[];
}

interface Bins {
  ffmpeg: string;
  ffprobe: string;
  version: string;
}

export interface ProbeInfo {
  formatName: string;
  durationSec: number;
  video: { codec: string; width: number; height: number } | null;
  audio: { codec: string } | null;
}

function run(file: string, args: string[], signal: AbortSignal, timeoutMs: number): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { signal, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024, env: { PATH: "/usr/bin:/bin" }, shell: false, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stderr: String(stderr).slice(-2000) }));
      else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

async function findBins(dirs: string[], signal: AbortSignal): Promise<Bins | null> {
  for (const dir of dirs) {
    const ffmpeg = path.join(dir, process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
    const ffprobe = path.join(dir, process.platform === "win32" ? "ffprobe.exe" : "ffprobe");
    const ok = await Promise.all([access(ffmpeg, constants.X_OK), access(ffprobe, constants.X_OK)]).then(() => true, () => false);
    if (!ok) continue;
    const { stdout } = await run(ffmpeg, ["-hide_banner", "-version"], signal, 5_000);
    return { ffmpeg, ffprobe, version: /ffmpeg version (\S+)/.exec(stdout)?.[1] ?? "unknown" };
  }
  return null;
}

export async function ffprobeInfo(ffprobe: string, file: string, signal: AbortSignal): Promise<ProbeInfo> {
  const { stdout } = await run(ffprobe, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], signal, 15_000);
  const j = JSON.parse(stdout) as { format?: { format_name?: string; duration?: string }; streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number }[] };
  const v = j.streams?.find((s) => s.codec_type === "video");
  const a = j.streams?.find((s) => s.codec_type === "audio");
  return {
    formatName: j.format?.format_name ?? "",
    durationSec: Number(j.format?.duration ?? NaN),
    video: v ? { codec: v.codec_name ?? "", width: v.width ?? 0, height: v.height ?? 0 } : null,
    audio: a ? { codec: a.codec_name ?? "" } : null,
  };
}

function even(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2);
}

export function trimPlan(info: ProbeInfo, req: CapabilityRequest): { start: number; duration: number; filter: string; width: number; height: number } | string {
  const start = Math.max(0, num(req, "startSec", 0));
  const want = num(req, "durationSec", 12);
  if (!(want > 0) || want > MAX_OUTPUT_SECONDS) return `durationSec must be between 0 and ${MAX_OUTPUT_SECONDS}`;
  if (start >= info.durationSec) return `start ${start}s is past the end of the ${info.durationSec.toFixed(2)}s clip`;
  const duration = Math.min(want, info.durationSec - start);
  const aspect = str(req, "aspect", "original");
  if (!(aspect in ASPECTS)) return `aspect must be one of ${Object.keys(ASPECTS).join(", ")}`;
  const target = ASPECTS[aspect];
  const fit = str(req, "fit", "crop");
  if (fit !== "crop" && fit !== "pad") return "fit must be crop or pad";
  const vw = info.video!.width;
  const vh = info.video!.height;
  if (!target) return { start, duration, filter: `scale=${even(vw)}:${even(vh)},setsar=1`, width: even(vw), height: even(vh) };
  const [tw, th] = target;
  const filter =
    fit === "crop"
      ? `scale=${tw}:${th}:force_original_aspect_ratio=increase,crop=${tw}:${th},setsar=1`
      : `scale=${tw}:${th}:force_original_aspect_ratio=decrease,pad=${tw}:${th}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1`;
  return { start, duration, filter, width: tw, height: th };
}

async function checkInput(bins: Bins, input: Artifact, signal: AbortSignal): Promise<ProbeInfo | string> {
  if (!input.localPath) return "input has no local file";
  const size = (await stat(input.localPath)).size;
  if (size > MAX_INPUT_BYTES) return `input is ${size} bytes, over the ${MAX_INPUT_BYTES} cap`;
  const info = await ffprobeInfo(bins.ffprobe, input.localPath, signal).catch((e: Error) => e.message);
  if (typeof info === "string") return `ffprobe could not read the clip: ${info}`;
  if (!info.formatName.split(",").some((f) => ALLOWED_CONTAINERS.has(f))) return `container ${info.formatName} is not allowlisted`;
  if (!info.video || !ALLOWED_VIDEO.has(info.video.codec)) return `video codec ${info.video?.codec ?? "none"} is not allowlisted`;
  if (info.audio && !ALLOWED_AUDIO.has(info.audio.codec)) return `audio codec ${info.audio.codec} is not allowlisted`;
  if (!(info.durationSec > 0) || info.durationSec > MAX_INPUT_SECONDS) return `clip duration ${info.durationSec}s is outside 0–${MAX_INPUT_SECONDS}s`;
  const fs = await statfs(path.dirname(input.localPath));
  if (fs.bavail * fs.bsize < size * 4 + 50 * 1024 * 1024) return "not enough free disk space for the output";
  return info;
}

function ffmpegAdapters(ctx: AdapterContext, opts: FfmpegOptions): RegisteredAdapter[] {
  const dirs = opts.binDirs ?? DEFAULT_BIN_DIRS;
  let bins: Promise<Bins | null> | null = null;
  const getBins = (signal: AbortSignal) => (bins ??= findBins(dirs, signal).catch(() => null));
  const probe = async (signal: AbortSignal, need: string[]): Promise<ProbeResult> => {
    const b = await getBins(signal);
    if (!b) return unavailable("ffmpeg and ffprobe are not installed in a standard location", "Install FFmpeg (for example `brew install ffmpeg`) and reopen IntentOS. Your original clip is untouched.");
    const { stdout } = await run(b.ffmpeg, ["-hide_banner", "-encoders"], signal, 5_000);
    const missing = need.filter((e) => !new RegExp(`\\s${e}\\s`).test(stdout));
    if (missing.length) return unavailable(`ffmpeg ${b.version} lacks encoders ${missing.join(", ")}`, "Install an FFmpeg build with libx264 and aac.");
    return available(`ffmpeg ${b.version} at ${b.ffmpeg}`);
  };
  const controllers = new Map<string, AbortController>();
  const withCancel = (reqId: string, signal: AbortSignal) => {
    const c = new AbortController();
    controllers.set(reqId, c);
    return AbortSignal.any([signal, c.signal]);
  };

  const trim = manifest({
    id: "video-trim.ffmpeg",
    provider: "FFmpeg (installed)",
    version: "fixed-recipe-1",
    operations: ["video.trim"],
    inputTypes: ["video/*"],
    outputTypes: ["video/mp4"],
    transport: "local_worker",
    platforms: ["darwin", "linux", "win32"],
    license: "user-owned",
    timeoutMs: 120_000,
  });
  const thumb = manifest({
    id: "video-thumbnail.ffmpeg",
    provider: "FFmpeg (installed)",
    version: "fixed-recipe-1",
    operations: ["video.thumbnail"],
    inputTypes: ["video/*"],
    outputTypes: ["image/png"],
    transport: "local_worker",
    platforms: ["darwin", "linux", "win32"],
    license: "user-owned",
    timeoutMs: 30_000,
  });

  const trimAdapter: Adapter = {
    manifest: trim,
    probe: (signal) => probe(signal, ["libx264", "aac"]),
    estimate: async () => trim.price,
    async execute(req, inputs, outer) {
      const t0 = performance.now();
      const signal = withCancel(req.id, outer);
      const b = await getBins(signal);
      if (!b) return failure("ffmpeg is not installed", 0, false);
      const input = inputs.find((a) => a.mediaType.startsWith("video/"));
      if (!input) return failure("Add the clip you want trimmed.", 0, false);
      const info = await checkInput(b, input, signal);
      if (typeof info === "string") return failure(info, performance.now() - t0, false);
      const plan = trimPlan(info, req);
      if (typeof plan === "string") return failure(plan, performance.now() - t0, false);
      const work = await ctx.store.workDir(req.id);
      try {
        const out = path.join(work, "trimmed.mp4");
        const args = ["-hide_banner", "-nostdin", "-v", "error", "-ss", plan.start.toFixed(3), "-t", plan.duration.toFixed(3), "-i", input.localPath!, "-map", "0:v:0", "-map", "0:a:0?", "-vf", plan.filter, "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", "-f", "mp4", out];
        await run(b.ffmpeg, args, signal, trim.timeoutMs);
        const got = await ffprobeInfo(b.ffprobe, out, signal);
        const problems: string[] = [];
        if (Math.abs(got.durationSec - plan.duration) > 0.25) problems.push(`output is ${got.durationSec.toFixed(2)}s, expected ${plan.duration.toFixed(2)}s`);
        if (got.video?.width !== plan.width || got.video?.height !== plan.height) problems.push(`output is ${got.video?.width}x${got.video?.height}, expected ${plan.width}x${plan.height}`);
        if (problems.length) return failure(`ffprobe verification failed: ${problems.join("; ")}`, performance.now() - t0, false);
        const art = await storeOutput(ctx.store, trim, req, inputs, new Uint8Array(await readFile(out)), "video/mp4");
        const limitations = [`Verified with ffprobe: ${got.durationSec.toFixed(2)} s at ${got.video!.width}x${got.video!.height}. Original clip kept unchanged.`];
        if (plan.duration < num(req, "durationSec", 12)) limitations.push(`The clip is shorter than requested, so the result is ${plan.duration.toFixed(2)} s.`);
        return { ok: true, artifacts: [art], usage: localUsage(performance.now() - t0), limitations };
      } catch (err) {
        if (signal.aborted) throw err;
        return failure(`ffmpeg failed: ${(err as { stderr?: string }).stderr || (err as Error).message}`, performance.now() - t0, false);
      } finally {
        controllers.delete(req.id);
        await ctx.store.removeWorkDir(work).catch(() => undefined);
      }
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const b = await getBins(new AbortController().signal);
      const problems: string[] = [];
      for (const a of result.artifacts) {
        const info = await ffprobeInfo(b!.ffprobe, a.localPath!, new AbortController().signal).catch(() => null);
        if (!info?.video || info.video.codec !== "h264") problems.push(`${a.id} is not an H.264 video`);
      }
      return { ok: problems.length === 0, problems };
    },
    async cancel(id) {
      controllers.get(id)?.abort(new Error("cancelled"));
    },
    dispose: async () => undefined,
  };

  const thumbAdapter: Adapter = {
    manifest: thumb,
    probe: (signal) => probe(signal, ["png"]),
    estimate: async () => thumb.price,
    async execute(req, inputs, outer) {
      const t0 = performance.now();
      const signal = withCancel(req.id, outer);
      const b = await getBins(signal);
      if (!b) return failure("ffmpeg is not installed", 0, false);
      const input = inputs.find((a) => a.mediaType.startsWith("video/"));
      if (!input) return failure("Add the clip to take a thumbnail from.", 0, false);
      const info = await checkInput(b, input, signal);
      if (typeof info === "string") return failure(info, performance.now() - t0, false);
      const at = Math.min(Math.max(0, num(req, "atSec", 1)), Math.max(0, info.durationSec - 0.1));
      const width = even(Math.min(1920, Math.max(64, num(req, "width", 640))));
      const expectedHeight = even((info.video!.height * width) / info.video!.width);
      const work = await ctx.store.workDir(req.id);
      try {
        const out = path.join(work, "thumbnail.png");
        await run(b.ffmpeg, ["-hide_banner", "-nostdin", "-v", "error", "-ss", at.toFixed(3), "-i", input.localPath!, "-frames:v", "1", "-vf", `scale=${width}:${expectedHeight},setsar=1`, "-c:v", "png", "-f", "image2", out], signal, thumb.timeoutMs);
        const got = await ffprobeInfo(b.ffprobe, out, signal);
        if (got.video?.width !== width || got.video?.height !== expectedHeight) return failure(`thumbnail is ${got.video?.width}x${got.video?.height}, expected ${width}x${expectedHeight}`, performance.now() - t0, false);
        const bytes = new Uint8Array(await readFile(out));
        const art = await storeOutput(ctx.store, thumb, req, inputs, bytes, "image/png");
        return { ok: true, artifacts: [art], usage: localUsage(performance.now() - t0), limitations: [`Frame at ${at.toFixed(2)} s, verified ${width}x${expectedHeight} with ffprobe.`] };
      } catch (err) {
        if (signal.aborted) throw err;
        return failure(`ffmpeg failed: ${(err as { stderr?: string }).stderr || (err as Error).message}`, performance.now() - t0, false);
      } finally {
        controllers.delete(req.id);
        await ctx.store.removeWorkDir(work).catch(() => undefined);
      }
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const problems: string[] = [];
      for (const a of result.artifacts) {
        const head = new Uint8Array(((await ctx.store.bytes(a.id)) ?? new Uint8Array()).subarray(0, 8));
        if (![0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => head[i] === b)) problems.push(`${a.id} is not a PNG`);
      }
      return { ok: problems.length === 0, problems };
    },
    async cancel(id) {
      controllers.get(id)?.abort(new Error("cancelled"));
    },
    dispose: async () => undefined,
  };

  return [
    { adapter: trimAdapter, lane: "tool" },
    { adapter: thumbAdapter, lane: "tool" },
  ];
}

export { ffmpegAdapters };

