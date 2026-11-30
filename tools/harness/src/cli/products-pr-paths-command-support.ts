import { vi } from "vitest";
import type { CliDeps, FileSystem } from "../runtime/index.js";

/**
 * A file system that serves the files it is given and refuses every other call. The audit is read-only,
 * so a write, or a read of anything but a file it was given, fails the test that made it.
 */
export function fileSystemOver(files: Record<string, string>): FileSystem {
  const refused = (method: string) => (): Promise<never> =>
    Promise.reject(
      new Error(`products pr-paths called ${method}, which it must not`),
    );
  return {
    readLines: vi.fn<FileSystem["readLines"]>(),
    readFile: (path) =>
      files[path] === undefined
        ? Promise.reject(new Error(`no file at ${path}`))
        : Promise.resolve(files[path]),
    writeFile: refused("writeFile"),
    createFile: refused("createFile"),
    appendFile: refused("appendFile"),
    exists: refused("exists"),
    readdir: refused("readdir"),
    remove: refused("remove"),
    readlink: refused("readlink"),
    mtimeMs: refused("mtimeMs"),
    isDirectory: refused("isDirectory"),
    readHead: refused("readHead"),
    readFrom: refused("readFrom"),
    hasGlobMatch: refused("hasGlobMatch"),
  };
}

/** Deps for the pr-paths command: the fake file system above, a root, and captured output. */
export function commandDeps(
  root: string,
  files: Record<string, string>,
): { deps: CliDeps; out(): string; err(): string } {
  const out: string[] = [];
  const err: string[] = [];
  const deps: CliDeps = {
    // The runner is passed through to the gh helpers, which are mocked, so it is never called.
    runner: {
      run: () =>
        Promise.reject(new Error("products pr-paths runs no process itself")),
    },
    clock: {
      now: () => new Date(0),
      sleep: () => Promise.reject(new Error("products pr-paths does not wait")),
    },
    fs: fileSystemOver(files),
    root: () => Promise.resolve(root),
    ids: { next: () => "id-1" },
    env: {},
    cwd: "/work/tree",
    stdin: () => Promise.resolve(""),
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
  };
  return {
    deps,
    out: () => out.join(""),
    err: () => err.join(""),
  };
}
