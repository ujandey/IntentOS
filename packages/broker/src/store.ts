import { mkdir, readFile, rename, writeFile, lstat, realpath, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Artifact, Operation } from "@intentos/contracts";
import { sha256Hex } from "./digest";

const ARTIFACT_ID = /^sha256-[0-9a-f]{64}$/;
const MAX_ARTIFACT_BYTES = 512 * 1024 * 1024;

export interface ArtifactMeta {
  mediaType: string;
  source: string;
  license: string;
  attribution: string | null;
  provenance: { adapterId: string; operation: Operation | "import"; inputDigest: string };
}

export class PathEscapeError extends Error {}

export class ArtifactStore {
  readonly root: string;
  private resolvedRoot: string | null = null;

  constructor(dataDir: string) {
    this.root = path.resolve(dataDir);
  }

  async init(): Promise<void> {
    await mkdir(path.join(this.root, "blobs"), { recursive: true });
    await mkdir(path.join(this.root, "artifacts"), { recursive: true });
    await mkdir(path.join(this.root, "work"), { recursive: true });
    this.resolvedRoot = await realpath(this.root);
  }

  private get base(): string {
    if (!this.resolvedRoot) throw new Error("store not initialised");
    return this.resolvedRoot;
  }

  async owned(...segments: string[]): Promise<string> {
    const target = path.resolve(this.base, ...segments);
    if (target !== this.base && !target.startsWith(this.base + path.sep)) throw new PathEscapeError(`path escapes data dir: ${segments.join("/")}`);
    let cursor = target;
    while (cursor.startsWith(this.base + path.sep)) {
      const info = await lstat(cursor).catch(() => null);
      if (info?.isSymbolicLink()) throw new PathEscapeError(`symlink inside data dir: ${path.relative(this.base, cursor)}`);
      cursor = path.dirname(cursor);
    }
    return target;
  }

  async workDir(label: string): Promise<string> {
    const dir = await this.owned("work", `${label.replace(/[^a-z0-9-]/gi, "_").slice(0, 40)}-${randomUUID()}`);
    await mkdir(dir, { recursive: true });
    return dir;
  }

  async removeWorkDir(dir: string): Promise<void> {
    const checked = await this.owned(path.relative(this.base, dir));
    if (!checked.startsWith(path.join(this.base, "work") + path.sep)) throw new PathEscapeError("not a work dir");
    await rm(checked, { recursive: true, force: true });
  }

  async put(bytes: Uint8Array, meta: ArtifactMeta): Promise<Artifact> {
    if (bytes.byteLength > MAX_ARTIFACT_BYTES) throw new Error(`artifact exceeds ${MAX_ARTIFACT_BYTES} bytes`);
    const digest = sha256Hex(bytes);
    const id = `sha256-${digest}`;
    const blobDir = await this.owned("blobs", digest.slice(0, 2));
    await mkdir(blobDir, { recursive: true });
    const blobPath = await this.owned("blobs", digest.slice(0, 2), digest);
    const existing = await lstat(blobPath).catch(() => null);
    if (!existing) await atomicWrite(blobPath, bytes);
    const artifact: Artifact = {
      id,
      mediaType: meta.mediaType,
      bytes: bytes.byteLength,
      digest: `sha256:${digest}`,
      source: meta.source,
      license: meta.license,
      attribution: meta.attribution,
      localPath: blobPath,
      provenance: { ...meta.provenance, createdAt: new Date().toISOString() },
    };
    const metaPath = await this.owned("artifacts", `${id}.json`);
    const prior = await readFile(metaPath, "utf8").then((t) => JSON.parse(t) as Artifact).catch(() => null);
    if (prior && prior.mediaType === artifact.mediaType) return { ...prior, localPath: blobPath };
    await atomicWrite(metaPath, new TextEncoder().encode(JSON.stringify(artifact)));
    return artifact;
  }

  async get(id: string): Promise<Artifact | null> {
    if (!ARTIFACT_ID.test(id)) return null;
    const metaPath = await this.owned("artifacts", `${id}.json`);
    const text = await readFile(metaPath, "utf8").catch(() => null);
    if (!text) return null;
    const artifact = JSON.parse(text) as Artifact;
    const digest = id.slice("sha256-".length);
    return { ...artifact, localPath: await this.owned("blobs", digest.slice(0, 2), digest) };
  }

  async bytes(id: string): Promise<Uint8Array | null> {
    const artifact = await this.get(id);
    if (!artifact?.localPath) return null;
    const data = await readFile(artifact.localPath).catch(() => null);
    if (!data) return null;
    if (`sha256:${sha256Hex(data)}` !== artifact.digest) throw new Error(`stored bytes for ${id} fail digest check`);
    return new Uint8Array(data);
  }
}

async function atomicWrite(target: string, bytes: Uint8Array): Promise<void> {
  const tmp = `${target}.${randomUUID()}.tmp`;
  await writeFile(tmp, bytes, { flag: "wx" });
  for(let retry=0;;retry++){
    try { await rename(tmp, target); break; }
    catch(e){
      if(process.platform!=="win32" || retry>=7 || !["EPERM","EBUSY","EACCES"].includes((e as NodeJS.ErrnoException).code??""))throw e;
      await new Promise(resolve=>setTimeout(resolve,10*(retry+1)));
    }
  }
}

