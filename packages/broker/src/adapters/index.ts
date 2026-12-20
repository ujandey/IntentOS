import { gamePhysicsAdapter } from "@intentos/practice";
import type { AdapterContext, RegisteredAdapter } from "../types";
import { assetsSearchAdapter } from "./assets-search";
import { courtSvgLibraryAdapter } from "./court-svg-library";
import { courtSvgMcpAdapter, type CourtSvgMcpOptions } from "./court-svg-mcp";
import { designLintAdapter, nativeTokenLintAdapter } from "./design-lint";
import { ffmpegAdapters, type FfmpegOptions } from "./ffmpeg";
import { impeccableAdapter, type ImpeccableOptions } from "./impeccable";
import { sfxWavAdapter } from "./sfx-wav";
import { slidesHtmlAdapter } from "./slides-html";
import { stitchAdapter, type StitchOptions } from "./stitch";

export interface DefaultAdapterOptions {
  mcp?: CourtSvgMcpOptions;
  ffmpeg?: FfmpegOptions;
  impeccable?: ImpeccableOptions;
  stitch?: StitchOptions | false;
}

export function defaultAdapters(ctx: AdapterContext, opts: DefaultAdapterOptions = {}): RegisteredAdapter[] {
  return [
    courtSvgLibraryAdapter(ctx),
    courtSvgMcpAdapter(ctx, opts.mcp),
    sfxWavAdapter(ctx),
    slidesHtmlAdapter(ctx),
    ...ffmpegAdapters(ctx, opts.ffmpeg ?? {}),
    designLintAdapter(ctx),
    nativeTokenLintAdapter(ctx),
    impeccableAdapter(ctx, opts.impeccable),
    assetsSearchAdapter(ctx),
    { adapter: gamePhysicsAdapter(ctx.store), lane: "tool" },
    ...(opts.stitch === false ? [] : [stitchAdapter(ctx, opts.stitch ?? {})]),
  ];
}

export {
  assetsSearchAdapter,
  courtSvgLibraryAdapter,
  courtSvgMcpAdapter,
  designLintAdapter,
  nativeTokenLintAdapter,
  ffmpegAdapters,
  impeccableAdapter,
  sfxWavAdapter,
  slidesHtmlAdapter,
  stitchAdapter,
};

