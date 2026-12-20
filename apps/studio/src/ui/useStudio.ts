import { useCallback, useEffect, useRef, useState } from "react";
import type { SiteSpec } from "@intentos/contracts";
import type { RunEvent, StatusResponse } from "../shared/api";
import { applyOps, type EditOp } from "../shared/edit";
import type { Project } from "../shared/project";
import { api, ApiError, subscribe } from "./api";

type Source = "control" | "content" | "correction" | "mix";
interface Pending {
  ops: EditOp[];
  label: string;
  source: Source;
}

const LAST_KEY = "intentos:last-project";

function remember(id: string | null) {
  try {
    if (id) localStorage.setItem(LAST_KEY, id);
    else localStorage.removeItem(LAST_KEY);
  } catch {
    /* storage blocked */
  }
}

export function useStudio() {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [project, setProjectState] = useState<Project | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string; state: string; updatedAt: string }[]>([]);
  const [broken, setBroken] = useState<{ id: string; problem: string; recoverable: boolean }[]>([]);
  const [draft, setDraft] = useState<SiteSpec | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const projectRef = useRef<Project | null>(null);
  const queue = useRef<Pending[]>([]);
  const busy = useRef(false);

  const setProject = useCallback((p: Project | null) => {
    projectRef.current = p;
    setProjectState(p);
    remember(p?.id ?? null);
  }, []);

  const refreshList = useCallback(async () => {
    try {
      const r = await api.list();
      setProjects(r.projects);
      setBroken(r.broken ?? []);
    } catch {
      /* list is optional */
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const s = await api.status();
        if (alive) setStatus(s);
      } catch {
        /* offline server */
      }
    };
    void poll();
    const t = setInterval(poll, 15_000);
    void refreshList();
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_KEY);
    } catch {
      last = null;
    }
    if (last)
      api
        .get(last)
        .then((r) => alive && setProject(r.project))
        .catch((e: ApiError) => {
          remember(null);
          if (alive && e.status === 422) setError("The project you had open last is damaged, so it was not opened. See the list above.");
        });
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [refreshList, setProject]);

  const projectId = project?.id ?? null;
  useEffect(() => {
    if (!projectId) return;
    setEvents([]);
    return subscribe(projectId, (e) => {
      setEvents((xs) => [...xs.slice(-80), e]);
      if (["interpret.done", "directions", "check", "build.assets", "voice"].includes(e.phase) && e.outcome !== "started") {
        api
          .get(projectId)
          .then((r) => {
            if (queue.current.length === 0 && !busy.current) setProject(r.project);
          })
          .catch(() => undefined);
        if (e.phase === "interpret.done") {
          setRunId(null);
          void refreshList();
        }
      }
    });
  }, [projectId, setProject, refreshList]);

  const run = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | null> => {
      setError(null);
      try {
        return await fn();
      } catch (e) {
        const err = e as ApiError;
        if (err.project) setProject(err.project);
        setError(err.message);
        return null;
      }
    },
    [setProject],
  );

  const drain = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      while (queue.current.length) {
        const item = queue.current.shift()!;
        const p = projectRef.current;
        if (!p) break;
        try {
          const r = await api.edit(p.id, p.version, item.ops, item.label, item.source);
          projectRef.current = r.project;
          if (queue.current.length === 0) {
            setProject(r.project);
            setDraft(null);
          }
        } catch (e) {
          const err = e as ApiError;
          queue.current = [];
          if (err.project) setProject(err.project);
          setDraft(null);
          setError(err.status === 409 ? "This project changed in another window. Showing the latest version." : err.message);
        }
      }
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [setProject]);

  const commit = useCallback(
    (ops: EditOp[], label: string, source: Source = "control") => {
      const base = draft ?? projectRef.current?.spec;
      if (!base) return;
      const r = applyOps(base, ops);
      if (!r.ok) {
        setError(r.reason);
        return;
      }
      setError(null);
      setDraft(r.spec);
      const last = queue.current.at(-1);
      if (last && last.source === source && last.ops.length === ops.length && last.ops.every((o, i) => o.path === ops[i]!.path)) last.ops = ops;
      else queue.current.push({ ops, label, source });
      void drain();
    },
    [draft, drain],
  );

  const open = useCallback(
    async (id: string) => {
      const r = await run(() => api.get(id));
      if (r) {
        setDraft(null);
        setProject(r.project);
      }
    },
    [run, setProject],
  );

  const newProject = useCallback(() => {
    setDraft(null);
    setProject(null);
    setError(null);
    void refreshList();
  }, [refreshList, setProject]);

  const interpret = useCallback(
    async (raw: string, mode: "auto" | "manual") => {
      let p = projectRef.current;
      if (!p || p.state !== "draft") {
        const c = await run(() => api.create(raw));
        if (!c) return;
        p = c.project;
        setProject(p);
      }
      const r = await run(() => api.interpret(p.id, raw, mode));
      if (r) {
        setRunId(r.runId);
        const g = await api.get(p.id).catch(() => null);
        if (g) setProject(g.project);
      }
      void refreshList();
    },
    [run, setProject, refreshList],
  );

  const apply = useCallback(
    async (fn: (id: string) => Promise<{ project: Project }>) => {
      const p = projectRef.current;
      if (!p) return null;
      const r = await run(() => fn(p.id));
      if (r) {
        setDraft(null);
        setProject(r.project);
      }
      return r;
    },
    [run, setProject],
  );

  const recover = useCallback(
    async (id: string) => {
      const r = await run(() => api.recover(id));
      if (r) {
        setDraft(null);
        setProject(r.project);
      }
      void refreshList();
    },
    [run, setProject, refreshList],
  );

  return { status, project, projects, broken, recover, draft, setDraft, events, error, setError, runId, saving, commit, open, newProject, interpret, apply, run, refreshList, setProject };
}

export type Studio = ReturnType<typeof useStudio>;
