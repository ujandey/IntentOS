export type RunPhase =
  | "interpret.start"
  | "interpret.model"
  | "interpret.repair"
  | "interpret.manual"
  | "interpret.done"
  | "directions"
  | "build.assets"
  | "check"
  | "export"
  | "voice";

export type RunOutcome = "started" | "ok" | "failed" | "cancelled" | "stale" | "progress";

export interface RunEvent {
  requestId: string;
  runId: string;
  projectId: string;
  phase: RunPhase;
  at: string;
  outcome: RunOutcome;
  message: string;
  quantities: Record<string, number>;
}

export interface StatusResponse {
  ollama: {
    reachable: boolean;
    version: string | null;
    chosen: string | null;
    alternatives: string[];
    installed: string[];
    digest: string | null;
    error: string | null;
    install: string;
  };
  mode: "qwen" | "manual";
  modelRequestsSinceLaunch: number;
  voice: { configured: boolean; destination: string };
}

export const PLAYTEST_HOST = "https://intentos.piyushnitagartala.workers.dev/playtest/";

