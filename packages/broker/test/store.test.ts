import { mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ArtifactStore, PathEscapeError } from "../src/store";
import { tempDir } from "./helpers";

const meta = { mediaType: "text/plain", source: "t", license: "original", attribution: null, provenance: { adapterId: "t", operation: "import" as const, inputDigest: "x" } };

describe("content-addressed store", () => {
  it("stores by digest, deduplicates and verifies bytes on read", async () => {
    const { dir } = await tempDir("store");
    const s = new ArtifactStore(dir);
    await s.init();
    const a = await s.put(new TextEncoder().encode("hello"), meta);
    const b = await s.put(new TextEncoder().encode("hello"), meta);
    expect(a.id).toBe("sha256-2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
    expect(b.id).toBe(a.id);
    expect(new TextDecoder().decode((await s.bytes(a.id))!)).toBe("hello");
    await writeFile(a.localPath!, "tampered");
    await expect(s.bytes(a.id)).rejects.toThrow("fail digest check");
  });

  it("rejects traversal, malformed ids and symlink escapes", async () => {
    const { dir } = await tempDir("store2");
    const outside = (await tempDir("outside")).dir;
    const s = new ArtifactStore(dir);
    await s.init();
    await expect(s.owned("..", "etc")).rejects.toBeInstanceOf(PathEscapeError);
    expect(await s.get("../../etc/passwd")).toBeNull();
    await mkdir(path.join(dir, "work"), { recursive: true });
    await symlink(outside, path.join(dir, "work", "link"), process.platform === "win32" ? "junction" : "dir");
    await expect(s.owned("work", "link", "file")).rejects.toThrow("symlink inside data dir");
  });
});

