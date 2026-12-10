import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import {
  installDependencies,
  storeKey,
  UnsharedLinkError,
  type LinkTree,
} from "./dependency-store.js";
import { failed, fakeRunner, ok } from "./fake-runner-support.js";
import { describeFailure } from "./describe-failure.js";

vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "npm said no"),
}));

const RUNTIME = { node: "v26.14.0", platform: "linux", arch: "x64" };
const PKG = "/main/.claude/worktrees/x/tools/harness";
const MODULES = `${PKG}/node_modules`;
const LOCK = '{"lockfileVersion":3}';
const KEY = storeKey("harness", LOCK, RUNTIME);
const STORE = `/main/.kore/node-store/${KEY}`;
const CACHES = [".cache", ".vite", ".vitest"];

const readFile = vi.fn<(path: string) => Promise<string>>();
const exists = vi.fn<(path: string) => Promise<boolean>>();
const stderr = vi.fn<(text: string) => void>();
const copy = vi.fn<LinkTree["copy"]>();
const seal = vi.fn<LinkTree["seal"]>();
const rename = vi.fn<LinkTree["rename"]>();
const remove = vi.fn<LinkTree["remove"]>();
const tree: LinkTree = { copy, seal, rename, remove };

const fsError = (message: string, code: string) =>
  Object.assign(new Error(message), { code, syscall: "link" });

function deps(runner: ReturnType<typeof fakeRunner>): CliDeps {
  return {
    runner: runner.runner,
    fs: { readFile, exists },
    ids: { next: () => "id1" },
    stderr,
  } as unknown as CliDeps;
}

const install = (runner: ReturnType<typeof fakeRunner>) =>
  installDependencies(deps(runner), tree, RUNTIME, {
    main: "/main",
    dir: PKG,
    name: "harness",
  });

const npmCalls = (runner: ReturnType<typeof fakeRunner>) =>
  runner.run.mock.calls.filter((call) => call[0] === "npm");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(describeFailure).mockReturnValue("npm said no");
  readFile.mockResolvedValue(LOCK);
  exists.mockResolvedValue(false);
  copy.mockResolvedValue();
  seal.mockResolvedValue();
  rename.mockResolvedValue();
  remove.mockResolvedValue();
});

describe("storeKey", () => {
  it("changes when the lockfile changes", () => {
    expect(storeKey("harness", "{}", RUNTIME)).not.toBe(
      storeKey("harness", "{ }", RUNTIME),
    );
  });

  it("changes with the node version, platform or arch, so native binaries are never shared across them", () => {
    const keys = new Set([
      storeKey("harness", LOCK, RUNTIME),
      storeKey("harness", LOCK, { ...RUNTIME, node: "v26.15.0" }),
      storeKey("harness", LOCK, { ...RUNTIME, platform: "darwin" }),
      storeKey("harness", LOCK, { ...RUNTIME, arch: "arm64" }),
    ]);
    expect(keys.size).toBe(4);
  });

  it("starts with the package name", () => {
    expect(storeKey("kore", LOCK, RUNTIME)).toMatch(/^kore-[0-9a-f]{16}$/);
  });
});

describe("installDependencies with the key in the store", () => {
  beforeEach(() => {
    exists.mockImplementation((path) => Promise.resolve(path === STORE));
  });

  it("links the store into the worktree and runs no npm ci", async () => {
    const runner = fakeRunner(() => ok());
    expect(await install(runner)).toEqual({});
    expect(copy).toHaveBeenCalledWith(STORE, MODULES, CACHES);
    expect(npmCalls(runner)).toEqual([]);
  });

  it("reads the lockfile of the package it installs", async () => {
    await install(fakeRunner(() => ok()));
    expect(readFile).toHaveBeenCalledWith(`${PKG}/package-lock.json`);
  });

  it("falls back to npm ci when the store holds an absolute symlink", async () => {
    copy.mockRejectedValueOnce(new UnsharedLinkError("/s/.bin/tsc", "/x/tsc"));
    const runner = fakeRunner(() => ok());
    expect(await install(runner)).toEqual({});
    expect(npmCalls(runner)).toEqual([["npm", ["ci"], { cwd: PKG }]]);
  });

  it("rethrows an unexpected error and runs no npm ci", async () => {
    copy.mockRejectedValueOnce(new TypeError("bug"));
    const runner = fakeRunner(() => ok());
    await expect(install(runner)).rejects.toThrow("bug");
    expect(npmCalls(runner)).toEqual([]);
  });

  it("falls back to npm ci, after it removes the partial link, when the link fails", async () => {
    copy.mockRejectedValueOnce(fsError("EXDEV: cross-device link", "EXDEV"));
    const runner = fakeRunner(() => ok());
    expect(await install(runner)).toEqual({});
    expect(remove).toHaveBeenCalledWith(MODULES);
    expect(npmCalls(runner)).toEqual([["npm", ["ci"], { cwd: PKG }]]);
    expect(stderr).toHaveBeenCalledWith(
      `Could not link ${STORE} into ${MODULES}: EXDEV: cross-device link. npm ci ran instead.\n`,
    );
  });
});

describe("installDependencies with no key in the store", () => {
  it("runs npm ci, then seeds the store through a temporary directory and one rename", async () => {
    const runner = fakeRunner(() => ok());
    expect(await install(runner)).toEqual({});
    expect(npmCalls(runner)).toEqual([["npm", ["ci"], { cwd: PKG }]]);
    const temporary = `${STORE}.tmp-id1`;
    expect(copy).toHaveBeenCalledWith(MODULES, temporary, CACHES);
    expect(seal).toHaveBeenCalledWith(temporary);
    expect(rename).toHaveBeenCalledWith(temporary, STORE);
    expect(copy.mock.invocationCallOrder[0]).toBeLessThan(
      seal.mock.invocationCallOrder[0] ?? 0,
    );
    expect(seal.mock.invocationCallOrder[0]).toBeLessThan(
      rename.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("returns the npm error and seeds nothing when npm ci fails", async () => {
    const runner = fakeRunner(() => failed("boom"));
    expect(await install(runner)).toEqual({
      error: "npm ci failed for harness in the new worktree: npm said no.",
    });
    expect(copy).not.toHaveBeenCalled();
    expect(rename).not.toHaveBeenCalled();
  });

  it("removes its temporary directory and still succeeds when another spawn seeded the key first", async () => {
    rename.mockRejectedValueOnce(
      fsError("ENOTEMPTY: directory not empty", "ENOTEMPTY"),
    );
    const runner = fakeRunner(() => ok());
    expect(await install(runner)).toEqual({});
    expect(remove).toHaveBeenCalledWith(`${STORE}.tmp-id1`);
    expect(stderr).toHaveBeenCalledWith(
      `Could not add harness to the dependency store ${STORE}: ENOTEMPTY: directory not empty. The worktree is ready; the next spawn runs npm ci.\n`,
    );
  });

  it("rethrows a Node argument error that carries a code but no syscall, and renames nothing", async () => {
    copy.mockRejectedValueOnce(
      Object.assign(new TypeError("bad path"), {
        code: "ERR_INVALID_ARG_TYPE",
      }),
    );
    await expect(install(fakeRunner(() => ok()))).rejects.toThrow("bad path");
    expect(rename).not.toHaveBeenCalled();
  });

  it("rethrows an unexpected error while it seeds", async () => {
    seal.mockRejectedValueOnce(new TypeError("bug"));
    await expect(install(fakeRunner(() => ok()))).rejects.toThrow("bug");
  });

  it("never fails the spawn when the seed copy fails", async () => {
    copy.mockRejectedValueOnce(fsError("ENOSPC", "ENOSPC"));
    const runner = fakeRunner(() => ok());
    expect(await install(runner)).toEqual({});
    expect(rename).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalledWith(`${STORE}.tmp-id1`);
  });
});
