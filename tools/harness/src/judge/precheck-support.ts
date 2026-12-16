import { vi } from "vitest";
import type { CliDeps, FileSystem, Runner } from "../runtime/index.js";
import type { HostnameClaimReport } from "./hostname-claims.js";

export const NO_CLAIMS: HostnameClaimReport = {
  touches: false,
  behindBy: 0,
  refusals: [],
};

const untouched = (name: string) => (): Promise<never> =>
  Promise.reject(new Error(`the precheck does not use ${name}`));

const fileSystem: FileSystem = {
  readLines: vi.fn<FileSystem["readLines"]>(),
  readFile: untouched("readFile"),
  writeFile: untouched("writeFile"),
  createFile: untouched("createFile"),
  appendFile: untouched("appendFile"),
  exists: untouched("exists"),
  readdir: untouched("readdir"),
  remove: untouched("remove"),
  readlink: untouched("readlink"),
  mtimeMs: untouched("mtimeMs"),
  isDirectory: untouched("isDirectory"),
  readHead: untouched("readHead"),
  readFrom: untouched("readFrom"),
  hasGlobMatch: untouched("hasGlobMatch"),
};

export function ghAnswering(stdout: string): Runner["run"] {
  return async (_command, args) => ({
    stdout: args[0] === "api" && args.includes("--slurp") ? "[[]]" : stdout,
    stderr: "",
    code: 0,
  });
}

export function fakeDeps(runner: Runner): CliDeps {
  return {
    runner,
    clock: {
      now: () => new Date("2026-11-14T10:00:00.000Z"),
      sleep: untouched("sleep"),
    },
    root: () => Promise.resolve("/repo"),
    ids: { next: () => "id-1" },
    env: {},
    cwd: "/work/tree",
    stdin: untouched("stdin"),
    stdout: () => undefined,
    stderr: () => undefined,
    fs: fileSystem,
  };
}
