import type { RunEvent, RunOutcome, RunPhase } from "../shared/api";

type Listener = (e: RunEvent) => void;

export class EventBus {
  private listeners = new Set<Listener>();
  private recent: RunEvent[] = [];

  emit(e: Omit<RunEvent, "at" | "quantities" | "message"> & { message?: string; quantities?: Record<string, number> }): RunEvent {
    const ev: RunEvent = { ...e, at: new Date().toISOString(), message: e.message ?? "", quantities: e.quantities ?? {} };
    this.recent.push(ev);
    if (this.recent.length > 200) this.recent.shift();
    for (const l of this.listeners) l(ev);
    return ev;
  }

  history(projectId?: string): RunEvent[] {
    return this.recent.filter((e) => !projectId || e.projectId === projectId);
  }

  on(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

export function runEmitter(bus: EventBus, base: { requestId: string; runId: string; projectId: string }) {
  return (phase: RunPhase, outcome: RunOutcome, message = "", quantities: Record<string, number> = {}) => bus.emit({ ...base, phase, outcome, message, quantities });
}

