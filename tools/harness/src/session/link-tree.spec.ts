import type { Dirent, Stats } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnsharedLinkError } from "./dependency-store.js";
import { nodeLinkTree } from "./link-tree.js";

const fs = vi.hoisted(() => ({
  readdir: vi.fn(),
  mkdir: vi.fn(),
  link: vi.fn(),
  readlink: vi.fn(),
  symlink: vi.fn(),
  lstat: vi.fn(),
  chmod: vi.fn(),
  rename: vi.fn(),
  rm: vi.fn(),
}));
vi.mock("node:fs/promises", () => fs);

const entry = (name: string, kind: "dir" | "file" | "link"): Dirent =>
  ({
    name,
    isDirectory: () => kind === "dir",
    isFile: () => kind === "file",
    isSymbolicLink: () => kind === "link",
  }) as Dirent;

const TREE: Record<string, Dirent[]> = {
  "/s": [
    entry(".cache", "dir"),
    entry(".bin", "dir"),
    entry("a", "dir"),
    entry("top.json", "file"),
  ],
  "/s/.bin": [entry("tsc", "link")],
  "/s/a": [entry(".cache", "dir"), entry("index.js", "file")],
  "/s/a/.cache": [entry("kept.js", "file")],
};

beforeEach(() => {
  vi.resetAllMocks();
  fs.readdir.mockImplementation((dir: string) =>
    Promise.resolve(TREE[dir] ?? []),
  );
  fs.readlink.mockResolvedValue("../typescript/bin/tsc");
  fs.lstat.mockResolvedValue({ mode: 0o100644 } as Stats);
});

describe("nodeLinkTree.copy", () => {
  it("hard-links each file, makes each directory and recreates each symlink with its own target", async () => {
    await nodeLinkTree.copy("/s", "/d", [".cache"]);
    expect(fs.mkdir.mock.calls.map((call) => call[0])).toEqual([
      "/d",
      "/d/.bin",
      "/d/a",
      "/d/a/.cache",
    ]);
    expect(fs.link.mock.calls).toEqual([
      ["/s/a/.cache/kept.js", "/d/a/.cache/kept.js"],
      ["/s/a/index.js", "/d/a/index.js"],
      ["/s/top.json", "/d/top.json"],
    ]);
    expect(fs.symlink.mock.calls).toEqual([
      ["../typescript/bin/tsc", "/d/.bin/tsc"],
    ]);
  });

  it("skips the named directories only at the top level", async () => {
    await nodeLinkTree.copy("/s", "/d", [".cache"]);
    expect(fs.readdir).not.toHaveBeenCalledWith("/s/.cache", {
      withFileTypes: true,
    });
    expect(fs.mkdir).not.toHaveBeenCalledWith("/d/.cache", expect.anything());
  });

  it("refuses an absolute symlink, which would point back into the worktree it came from", async () => {
    fs.readlink.mockResolvedValue("/home/agent/x/tsc");
    const refused = nodeLinkTree.copy("/s", "/d", []);
    await expect(refused).rejects.toThrow(
      "/s/.bin/tsc is an absolute symlink to /home/agent/x/tsc, so it cannot be shared",
    );
    await expect(refused).rejects.toBeInstanceOf(UnsharedLinkError);
  });
});

describe("nodeLinkTree.seal", () => {
  it("removes the write bits of each file and leaves each directory writable", async () => {
    await nodeLinkTree.seal("/s");
    expect(fs.chmod.mock.calls).toEqual([
      ["/s/a/.cache/kept.js", 0o444],
      ["/s/a/index.js", 0o444],
      ["/s/top.json", 0o444],
    ]);
  });

  it("keeps the execute bits of an executable file", async () => {
    fs.lstat.mockResolvedValue({ mode: 0o100755 } as Stats);
    await nodeLinkTree.seal("/s/a/.cache");
    expect(fs.chmod).toHaveBeenCalledWith("/s/a/.cache/kept.js", 0o555);
  });
});

describe("nodeLinkTree.rename", () => {
  it("renames in one step", async () => {
    await nodeLinkTree.rename("/t", "/s");
    expect(fs.rename).toHaveBeenCalledWith("/t", "/s");
  });
});

describe("nodeLinkTree.remove", () => {
  it("removes a whole directory tree and ignores a missing one", async () => {
    await nodeLinkTree.remove("/d");
    expect(fs.rm).toHaveBeenCalledWith("/d", { recursive: true, force: true });
  });
});
