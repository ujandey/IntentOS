import type { RunEvent, StatusResponse } from "../shared/api";
import type { CorrectionResult } from "../shared/corrections";
import type { EditOp } from "../shared/edit";
import type { Project, UserRecord } from "../shared/project";
import type { ContextView } from "../server/context";
import type { RecordedRun } from "../server/recorded";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly project?: Project,
  ) {
    super(message);
  }
}

async function req<T>(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body !== undefined ? { "content-type": "application/json", ...headers } : headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; project?: Project };
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status, data.project);
  return data as T;
}

type P = { project: Project };

export const api = {
  status: () => req<StatusResponse>("GET", "/api/status"),
  list: () => req<{ projects: { id: string; name: string; state: string; updatedAt: string }[]; broken: { id: string; problem: string; recoverable: boolean }[] }>("GET", "/api/projects"),
  recover: (id: string) => req<P>("POST", `/api/projects/${id}/recover`, {}),
  context: (id: string) => req<{ context: ContextView }>("GET", `/api/projects/${id}/context`),
  saveUserRecord: (id: string, r: Omit<UserRecord, "updatedAt">) => req<P>("PUT", `/api/projects/${id}/user-record`, r),
  deleteUserRecord: (id: string) => req<P>("DELETE", `/api/projects/${id}/user-record`),
  recorded: () => req<{ recorded: RecordedRun }>("GET", "/api/recorded-run"),
  create: (raw: string) => req<P>("POST", "/api/projects", { raw }, { "idempotency-key": crypto.randomUUID() }),
  get: (id: string) => req<P>("GET", `/api/projects/${id}`),
  remove: (id: string) => req<{ deleted: boolean }>("DELETE", `/api/projects/${id}`),
  saveRaw: (id: string, raw: string) => req<P>("PUT", `/api/projects/${id}/raw`, { raw }),
  interpret: (id: string, raw: string, mode: "auto" | "manual") => req<{ runId: string; requestId: string }>("POST", `/api/projects/${id}/interpret`, { raw, mode }, { "idempotency-key": crypto.randomUUID() }),
  cancel: (runId: string) => req<{ cancelled: boolean }>("POST", `/api/runs/${runId}/cancel`, {}),
  editBrief: (id: string, baseVersion: number, b: { title?: string; goal?: string; avoid?: string[]; mustHave?: string[] }) => req<P>("PUT", `/api/projects/${id}/brief`, { baseVersion, ...b }),
  review: (id:string, body:object)=>req<P>("POST",`/api/projects/${id}/review`,body),
  answer: (id: string, questionId: string, optionId: string | null) => req<P>("POST", `/api/projects/${id}/answer`, { questionId, optionId }),
  select: (id: string, directionId: string) => req<P>("POST", `/api/projects/${id}/select`, { directionId }, { "idempotency-key": crypto.randomUUID() }),
  mix: (id: string, m: { layoutFrom: string; typeFrom: string; paletteFrom: string }) => req<P>("POST", `/api/projects/${id}/mix`, m),
  edit: (id: string, baseVersion: number, ops: EditOp[], label: string, source: "control" | "content" | "correction" | "mix") => req<P>("PATCH", `/api/projects/${id}/spec`, { baseVersion, ops, label, source }),
  undo: (id: string) => req<P>("POST", `/api/projects/${id}/undo`, {}),
  redo: (id: string) => req<P>("POST", `/api/projects/${id}/redo`, {}),
  correct: (id: string, text: string) => req<P & { resolution: CorrectionResult }>("POST", `/api/projects/${id}/correct`, { text }),
  snapshot: (id: string, name: string) => req<P>("POST", `/api/projects/${id}/snapshots`, { name }),
  restore: (id: string, sid: string) => req<P>("POST", `/api/projects/${id}/snapshots/${sid}/restore`, {}),
  deleteSnapshot: (id: string, sid: string) => req<P>("DELETE", `/api/projects/${id}/snapshots/${sid}`),
  test: (id: string, revision: number, events: unknown[]) => req<P>("POST", `/api/projects/${id}/test`, { revision, events }),
  publicSpec: (id: string) => req<{ file: unknown; shared: string[]; notShared: string[]; destination: string }>("GET", `/api/projects/${id}/public-spec`),
  nextTask: (id: string) => req<{ prompt: string }>("GET", `/api/projects/${id}/next-task`),
  receipt: (id: string) => req<{ receipt: Record<string, unknown> }>("GET", `/api/projects/${id}/receipt`),
  voiceConsent: () => req<{ consented: boolean; destination: string }>("GET", "/api/voice/consent"),
  setVoiceConsent: (allow: boolean) => req<{ consented: boolean; destination: string }>("POST", "/api/voice/consent", { allow }),
  async voice(blob: Blob, projectId: string | null): Promise<{ text: string; language: string }> {
    const res = await fetch(`/api/voice${projectId ? `?projectId=${projectId}` : ""}`, { method: "POST", credentials: "same-origin", headers: { "content-type": blob.type || "audio/webm" }, body: blob });
    const data = (await res.json().catch(() => ({}))) as { error?: string; text?: string; language?: string };
    if (!res.ok) throw new ApiError(data.error ?? "Voice failed. You can keep typing.", res.status);
    return { text: data.text ?? "", language: data.language ?? "en" };
  },
};

export function subscribe(projectId: string, on: (e: RunEvent) => void): () => void {
  const es = new EventSource(`/api/events?projectId=${encodeURIComponent(projectId)}`);
  es.addEventListener("run", (m) => {
    try {
      on(JSON.parse((m as MessageEvent).data) as RunEvent);
    } catch {
      /* ignore malformed */
    }
  });
  return () => es.close();
}
