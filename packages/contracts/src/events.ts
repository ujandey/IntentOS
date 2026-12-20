import { z } from "zod";
import { ActionTypeSchema } from "./interaction";

export const ViewportClassSchema = z.enum(["narrow", "medium", "wide"]);
export type ViewportClass = z.infer<typeof ViewportClassSchema>;

export function viewportClass(widthPx: number): ViewportClass {
  return widthPx < 600 ? "narrow" : widthPx < 1024 ? "medium" : "wide";
}

const componentIdSchema = z.string().regex(/^[a-z0-9][a-z0-9:-]{0,95}$/);

const base = {
  seq: z.number().int().nonnegative().max(10_000),
  t: z.number().int().nonnegative().max(60 * 60 * 1000),
  revision: z.number().int().nonnegative(),
  viewport: ViewportClassSchema,
};

export const TaskEventSchema = z.discriminatedUnion("type", [
  z.strictObject({ ...base, type: z.literal("task_start") }),
  z.strictObject({ ...base, type: z.literal("target_selected"), componentId: componentIdSchema, outcome: z.enum(["hit", "miss"]) }),
  z.strictObject({ ...base, type: z.literal("action"), componentId: componentIdSchema, action: ActionTypeSchema, targetId: z.string().max(48).nullable() }),
  z.strictObject({ ...base, type: z.literal("goal_reached") }),
  z.strictObject({ ...base, type: z.literal("give_up") }),
  z.strictObject({ ...base, type: z.literal("feedback"), componentId: componentIdSchema, note: z.string().trim().max(280) }),
]);
export type TaskEvent = z.infer<typeof TaskEventSchema>;
export type TaskEventType = TaskEvent["type"];

export const RUNTIME_MESSAGE = "intentos:runtime" as const;

export type RuntimeMessage =
  | { source: typeof RUNTIME_MESSAGE; nonce: string; kind: "event"; event: TaskEvent }
  | { source: typeof RUNTIME_MESSAGE; nonce: string; kind: "pointed"; componentId: string; label: string }
  | { source: typeof RUNTIME_MESSAGE; nonce: string; kind: "ready"; revision: number }
  | {
      source: typeof RUNTIME_MESSAGE;
      nonce: string;
      kind: "layout";
      anchors: LayoutAnchor[];
      viewportW: number;
      scrollH: number;
    };

export const MAX_LAYOUT_ANCHORS = 80;

export type LayoutAnchor = { componentId: string; x: number; y: number; w: number; h: number };

export type ComponentKind = "action" | "row" | "card" | "filter" | "section" | "heading" | "nav";

export function componentId(kind: ComponentKind, ...parts: string[]): string {
  return [kind, ...parts].join(":");
}

export const HOST_MESSAGE = "intentos:host" as const;

export type HostCommand =
  | { kind: "point_mode"; enabled: boolean }
  | { kind: "reset" }
  | { kind: "highlight"; componentId: string | null };

export const RUNTIME_CONFIG_ID = "intentos-config" as const;

export interface HostMessage {
  source: typeof HOST_MESSAGE;
  nonce: string;
  command: HostCommand;
}

