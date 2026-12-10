import { execFileSync } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nodeLinkTree } from "../../src/session/index.js";

let root: string;
let source: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "link-tree-"));
  source = join(root, "source");
  await mkdir(join(source, "pkg", "bin"), { recursive: true });
  await mkdir(join(source, ".bin"), { recursive: true });
  await mkdir(join(source, ".vite"), { recursive: true });
  await writeFile(join(source, "pkg", "index.js"), "module.exports = 1;\n");
  await writeFile(join(source, "pkg", "bin", "run"), "#!/bin/sh\n", {
    mode: 0o755,
  });
  await writeFile(join(source, ".vite", "results.json"), "{}");
  await symlink("../pkg/bin/run", join(source, ".bin", "run"));
});

afterEach(async () => {
  execFileSync("chmod", ["-R", "u+w", root]);
  await rm(root, { recursive: true, force: true });
});

describe("a store made with nodeLinkTree on the real file system", () => {
  it("shares each file by inode, keeps relative symlinks and leaves out the skipped caches", async () => {
    const store = join(root, "store");
    await nodeLinkTree.copy(source, store, [".vite"]);
    const original = await stat(join(source, "pkg", "index.js"));
    const linked = await stat(join(store, "pkg", "index.js"));
    expect(linked.ino).toBe(original.ino);
    expect(await readlink(join(store, ".bin", "run"))).toBe("../pkg/bin/run");
    await expect(stat(join(store, ".vite"))).rejects.toThrow("ENOENT");
  });

  it("makes a write to a sealed file fail, keeps the content and lets npm ci delete the tree", async () => {
    const store = join(root, "store");
    await nodeLinkTree.copy(source, store, []);
    await nodeLinkTree.seal(store);
    const worktree = join(root, "worktree");
    await nodeLinkTree.copy(store, worktree, []);
    await expect(
      writeFile(join(worktree, "pkg", "index.js"), "changed"),
    ).rejects.toThrow("EACCES");
    expect(await readFile(join(store, "pkg", "index.js"), "utf8")).toBe(
      "module.exports = 1;\n",
    );
    expect((await stat(join(store, "pkg", "bin", "run"))).mode & 0o777).toBe(
      0o555,
    );
    await rm(worktree, { recursive: true });
    await expect(stat(worktree)).rejects.toThrow("ENOENT");
    expect(await readFile(join(store, "pkg", "index.js"), "utf8")).toBe(
      "module.exports = 1;\n",
    );
  });

  it("renames a seeded temporary directory onto the key in one step, and refuses when the key exists", async () => {
    const temporary = join(root, "key.tmp-1");
    const key = join(root, "key");
    await nodeLinkTree.copy(source, temporary, []);
    await nodeLinkTree.rename(temporary, key);
    expect((await stat(key)).isDirectory()).toBe(true);
    const second = join(root, "key.tmp-2");
    await nodeLinkTree.copy(source, second, []);
    await expect(nodeLinkTree.rename(second, key)).rejects.toThrow(
      /ENOTEMPTY|EEXIST/,
    );
  });
});
