import { randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { BriefSchema, SiteSpecSchema } from "@intentos/contracts";
import { emptyModel } from "../shared/preference";
import type { Project } from "../shared/project";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KEEP_VERSIONS = 5;

export class StoreError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function newProject(raw = ""): Project {
  const now = new Date().toISOString();
  return {
    schema: 1,
    id: randomUUID(),
    version: 0,
    name: "Untitled",
    createdAt: now,
    updatedAt: now,
    state: "draft",
    raw,
    brief: null,
    briefLocks: [],
    briefNotes: [],
    questions: [],
    directions: [],
    selectedId: null,
    spec: null,
    goal: null,
    verified: null,
    history: { past: [], future: [] },
    snapshots: [],
    preference: emptyModel(),
    ledger: { modelRequests: 0, attempts: [], receipts: [], leftDevice: [] },
    checks: [],
    lastTest: null,
    plan: null,
    assets: [],
    lastError: null,
  };
}

export const DAMAGED = "This project file is damaged, so it was not opened. Nothing was changed on disk.";

function shapeProblem(p: Project): string | null {
  if (!p || typeof p !== "object" || Array.isArray(p)) return "not a JSON object";
  if (p.schema !== 1) return "unknown schema version";
  if (typeof p.id !== "string" || !UUID.test(p.id)) return "bad id";
  if (typeof p.version !== "number" || !Number.isInteger(p.version)) return "bad version";
  if (typeof p.name !== "string" || typeof p.raw !== "string" || typeof p.state !== "string") return "missing name, text or state";
  if (!Array.isArray(p.directions) || !Array.isArray(p.questions) || !Array.isArray(p.snapshots) || !Array.isArray(p.checks) || !Array.isArray(p.assets)) return "missing lists";
  if (!p.history || !Array.isArray(p.history.past) || !Array.isArray(p.history.future)) return "missing edit history";
  if (!p.ledger || !Array.isArray(p.ledger.attempts) || !Array.isArray(p.ledger.receipts) || typeof p.ledger.modelRequests !== "number") return "missing run ledger";
  if (!p.preference || typeof p.preference.updates !== "number" || !p.preference.weights) return "missing preferences";
  if (p.brief && !BriefSchema.safeParse(p.brief).success) return "brief does not match the schema";
  if (p.spec && !SiteSpecSchema.safeParse(p.spec).success) return "site does not match the schema";
  if (p.directions.some((c) => !c || !SiteSpecSchema.safeParse(c.spec).success)) return "a direction does not match the schema";
  return null;
}

function validate(p: Project): Project {
  const problem = shapeProblem(p);
  if (problem) throw new StoreError(`${DAMAGED} (${problem})`, 422);
  return p;
}

function parseProject(text: string, id: string): Project {
  let parsed: Project;
  try {
    parsed = JSON.parse(text) as Project;
  } catch {
    throw new StoreError(`${DAMAGED} (not valid JSON)`, 422);
  }
  const p = validate(parsed);
  if (p.id !== id) throw new StoreError(`${DAMAGED} (id does not match its folder)`, 422);
  return p;
}

export interface BrokenProject {
  id: string;
  problem: string;
  recoverable: boolean;
}

export class ProjectStore {
  private root: string;
  private locks = new Map<string, Promise<unknown>>();

  constructor(dataDir: string) {
    this.root = resolve(dataDir, "projects");
  }

  async init(): Promise<void> {
    await mkdir(this.root, { recursive: true });
    this.root = await realpath(this.root);
  }

  private dir(id: string): string {
    if (!UUID.test(id)) throw new StoreError("unknown project", 404);
    const d = resolve(this.root, id);
    if (!d.startsWith(this.root + sep)) throw new StoreError("bad project path", 400);
    return d;
  }

  private async safeFile(id: string, name: string): Promise<string> {
    const d = this.dir(id);
    const f = join(d, name);
    try {
      const st = await lstat(d);
      if (st.isSymbolicLink() || !st.isDirectory()) throw new StoreError("bad project path", 400);
      const real = await realpath(d);
      if (real !== d) throw new StoreError("bad project path", 400);
    } catch (e) {
      if (e instanceof StoreError) throw e;
      throw new StoreError("unknown project", 404);
    }
    return f;
  }

  async list(): Promise<{ id: string; name: string; state: string; updatedAt: string }[]> {
    return (await this.scan()).projects;
  }

  async scan(): Promise<{ projects: { id: string; name: string; state: string; updatedAt: string }[]; broken: BrokenProject[] }> {
    const projects: { id: string; name: string; state: string; updatedAt: string }[] = [];
    const broken: BrokenProject[] = [];
    for (const e of await readdir(this.root, { withFileTypes: true })) {
      if (!e.isDirectory() || !UUID.test(e.name)) continue;
      try {
        const p = await this.get(e.name);
        projects.push({ id: p.id, name: p.name, state: p.state, updatedAt: p.updatedAt });
      } catch (err) {
        if (err instanceof StoreError && err.status === 422) broken.push({ id: e.name, problem: /\(([^)]+)\)$/.exec(err.message)?.[1] ?? err.message, recoverable: (await this.lastGoodVersion(e.name)) !== null });
      }
    }
    return { projects: projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), broken };
  }

  async get(id: string): Promise<Project> {
    const f = await this.safeFile(id, "project.json");
    let text: string;
    try {
      text = await readFile(f, "utf8");
    } catch {
      throw new StoreError("unknown project", 404);
    }
    return parseProject(text, id);
  }

  private async lastGoodVersion(id: string): Promise<Project | null> {
    const d = this.dir(id);
    const names = await readdir(d).catch(() => [] as string[]);
    const versions = names.filter((n) => /^project\.v\d+\.json$/.test(n)).map((n) => Number(n.slice(9, -5))).sort((a, b) => b - a);
    for (const v of versions) {
      try {
        const st = await lstat(join(d, `project.v${v}.json`));
        if (st.isSymbolicLink()) continue;
        return parseProject(await readFile(join(d, `project.v${v}.json`), "utf8"), id);
      } catch {
        continue;
      }
    }
    return null;
  }

  async recover(id: string): Promise<Project> {
    const f = await this.safeFile(id, "project.json");
    try {
      await this.get(id);
      throw new StoreError("This project is not damaged.", 409);
    } catch (e) {
      if (!(e instanceof StoreError) || e.status !== 422) throw e;
    }
    const good = await this.lastGoodVersion(id);
    if (!good) throw new StoreError("No earlier saved version of this project could be read. The damaged file was left as it is.", 422);
    await rename(f, join(this.dir(id), `project.damaged-${Date.now()}.json`));
    await this.write(good);
    return good;
  }

  async create(p: Project): Promise<Project> {
    const d = this.dir(p.id);
    await mkdir(d, { recursive: false });
    await this.write(p);
    return p;
  }

  private async write(p: Project): Promise<void> {
    const d = this.dir(p.id);
    const f = await this.safeFile(p.id, "project.json");
    const tmp = join(d, `.project.${process.pid}.${randomUUID()}.tmp`);
    await writeFile(tmp, JSON.stringify(p), { encoding: "utf8", mode: 0o600 });
    for(let retry=0;;retry++){
    try { await rename(tmp, f); break; }
    catch(e){
      if(process.platform!=="win32" || retry>=7 || !["EPERM","EBUSY","EACCES"].includes((e as NodeJS.ErrnoException).code??""))throw e;
      await new Promise(resolve=>setTimeout(resolve,10*(retry+1)));
    }
  }
    await writeFile(join(d, `project.v${p.version}.json`), JSON.stringify(p), { mode: 0o600 });
    const old = (await readdir(d)).filter((n) => /^project\.v\d+\.json$/.test(n)).map((n) => Number(n.slice(9, -5))).sort((a, b) => a - b);
    for (const v of old.slice(0, Math.max(0, old.length - KEEP_VERSIONS))) await rm(join(d, `project.v${v}.json`), { force: true });
  }

  async mutate(id: string, fn: (p: Project) => Project | Promise<Project>, expectVersion?: number): Promise<Project> {
    const prev = this.locks.get(id) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(async () => {
      const cur = await this.get(id);
      if (expectVersion !== undefined && cur.version !== expectVersion) throw Object.assign(new StoreError("project changed since this edit was made", 409), { current: cur });
      const next = await fn(structuredClone(cur));
      next.version = cur.version + 1;
      next.updatedAt = new Date().toISOString();
      validate(next);
      await this.write(next);
      return next;
    });
    this.locks.set(id, run);
    try {
      return await run;
    } finally {
      if (this.locks.get(id) === run) this.locks.delete(id);
    }
  }

  async writeAsset(id: string, name: string, bytes: Uint8Array): Promise<string> {
    if (!/^[a-f0-9]{16,64}\.(svg|wav|html|json)$/.test(name)) throw new StoreError("bad asset name", 400);
    await this.safeFile(id, "project.json");
    const d = join(this.dir(id), "assets");
    await mkdir(d, { recursive: true });
    const f = join(d, name);
    if (!resolve(f).startsWith(d + sep)) throw new StoreError("bad asset path", 400);
    await writeFile(f, bytes, { mode: 0o600 });
    return `assets/${name}`;
  }

  async readAsset(id: string, rel: string): Promise<Uint8Array | null> {
    if (!/^assets\/[a-f0-9]{16,64}\.(svg|wav|html|json)$/.test(rel)) return null;
    const f = resolve(this.dir(id), rel);
    if (!f.startsWith(this.dir(id) + sep)) return null;
    try {
      const st = await lstat(f);
      if (st.isSymbolicLink()) return null;
      return new Uint8Array(await readFile(f));
    } catch {
      return null;
    }
  }

  async remove(id: string): Promise<void> {
    await this.safeFile(id, "project.json");
    await rm(this.dir(id), { recursive: true, force: true });
  }
}

