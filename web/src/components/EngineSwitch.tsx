import type { EngineId } from "../../../shared/contract";

export type EngineState = "checking" | "up" | "down";
export type EngineStatus = Record<EngineId, EngineState>;

/** The engines, in menu order. The picker itself is the model menu of the prompt bar (see Composer). */
export const ENGINE_OPTIONS: { id: EngineId; label: string; name: string }[] = [
  { id: "rules", label: "Rules only", name: "Rules" },
  { id: "cloud", label: "Cloud", name: "Cloud" },
  { id: "gemini", label: "Gemini", name: "Gemini" },
  { id: "local", label: "Operator tunnel", name: "Operator tunnel" },
];

export const ENGINE_STATE_LABEL: Record<EngineState, string> = {
  up: "Online",
  checking: "Checking",
  down: "Offline",
};

/** One sentence saying which engines cannot be used right now, or null when all are up. */
export function engineNote(status: EngineStatus): string | null {
  const off = ENGINE_OPTIONS.filter((o) => status[o.id] !== "up");
  if (off.some((o) => status[o.id] === "checking")) return "Checking which engines are online.";
  if (off.length === 0) return null;
  return `${off.map((o) => o.name).join(", ").replace(/, ([^,]*)$/, " and $1")} ${off.length > 1 ? "are" : "is"} not available on this server.`;
}

