// Fixtures shared by the rehearsal's specs. A support file is not a unit, so it needs no spec of its own (ADR 0098).
import { vi } from "vitest";
import { runCommands } from "../evidence/index.js";
import { readManifest, readOverlay, withFlagOn } from "../flag/index.js";
import type { FileSystem, Runner, RunResult } from "../runtime/index.js";
import { offlineRender } from "./offline-render.js";
import type { RehearseRequest } from "./rehearse.js";
import { compareRenders } from "./render-compare.js";

export const ROOT = "/repo";
export const HEAD = "0123456789abcdef0123456789abcdef01234567";
export const MAIN = "fedcba9876543210fedcba9876543210fedcba98";
export const HEAD_DIR = `${ROOT}/.kore/rehearsal/flag-x-head-0123456789ab`;
export const MAIN_DIR = `${ROOT}/.kore/rehearsal/flag-x-main-fedcba987654`;
export const RECORD = `${ROOT}/.kore/rehearsal/flag-x-0123456789ab.json`;
export const KORE = `${ROOT}/tools/kore/dist/src/cli/cli.js`;
export const OVERLAY = "infra/environments/local/environment.yaml";
export const REQUEST: RehearseRequest = {
  flag: "flag-x",
  tests: ["npx vitest run src/x.spec.ts"],
  root: ROOT,
  at: new Date("2026-11-29T10:00:00.000Z"),
};
const OK: RunResult = { stdout: "", stderr: "", code: 0 };

export interface Options {
  applies?: string[];
  status?: string;
  mainCode?: number;
  /** The exit code of the link of kore's build; a non-zero one fails it. */
  linkCode?: number;
}

/** The process environment a rehearsal is given; a git hook's GIT_* variables are in it, to be stripped. */
export const ENV = { PATH: "/usr/bin", GIT_DIR: "/real/repo/.git" };

/** A runner that answers git from the options, and every other command with success. Its mock is returned beside it. */
export function runnerFor(options: Options = {}) {
  const run = vi.fn<Runner["run"]>((command, args) => {
    if (command === "ln") {
      return Promise.resolve(
        options.linkCode === undefined || options.linkCode === 0
          ? OK
          : { stdout: "", stderr: "ln: File exists", code: options.linkCode },
      );
    }
    if (command !== "git") {
      return Promise.resolve(OK);
    }
    const key = args.join(" ");
    if (key === "rev-parse HEAD") {
      return Promise.resolve({ ...OK, stdout: `${HEAD}\n` });
    }
    if (key === "rev-parse origin/main") {
      return Promise.resolve(
        options.mainCode === undefined || options.mainCode === 0
          ? { ...OK, stdout: `${MAIN}\n` }
          : { stdout: "", stderr: "unknown revision", code: options.mainCode },
      );
    }
    if (key === "status --porcelain") {
      return Promise.resolve({ ...OK, stdout: options.status ?? "" });
    }
    return Promise.resolve(OK);
  });
  const runner: Runner = { run };
  return { run, runner };
}

/** A file system whose every method is a typed mock; the ones a spec asserts on are returned beside it. */
export function fsFor() {
  const exists = vi.fn<FileSystem["exists"]>(() => Promise.resolve(true));
  const readFile = vi.fn<FileSystem["readFile"]>(() => Promise.resolve("{}"));
  const writeFile = vi.fn<FileSystem["writeFile"]>(() => Promise.resolve());
  const fs: FileSystem = {
    readFile,
    writeFile,
    createFile: vi.fn<FileSystem["createFile"]>(),
    appendFile: vi.fn<FileSystem["appendFile"]>(),
    exists,
    readdir: vi.fn<FileSystem["readdir"]>(),
    remove: vi.fn<FileSystem["remove"]>(),
    readlink: vi.fn<FileSystem["readlink"]>(),
    mtimeMs: vi.fn<FileSystem["mtimeMs"]>(),
    isDirectory: vi.fn<FileSystem["isDirectory"]>(),
    readHead: vi.fn<FileSystem["readHead"]>(),
    readFrom: vi.fn<FileSystem["readFrom"]>(),
    hasGlobMatch: vi.fn<FileSystem["hasGlobMatch"]>(),
  };
  return { fs, exists, writeFile };
}

/** Each collaborator answers for a rehearsal that passes, unless a spec changes its answer. */
export function arrange(options: Options = {}) {
  const { run, runner } = runnerFor(options);
  const { fs, exists, writeFile } = fsFor();
  vi.mocked(readManifest).mockResolvedValue([
    {
      name: "flag-x",
      kind: "feature",
      applies: options.applies ?? ["local", "vps"],
      requires: [],
      pending: false,
      notApplicable: [],
    },
  ]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: OVERLAY,
    text: "{}",
    features: { "flag-x": false },
    production: false,
  });
  vi.mocked(withFlagOn).mockReturnValue('{"flag-x": true}');
  vi.mocked(runCommands).mockResolvedValue([
    { command: REQUEST.tests[0] ?? "", code: 0, output: "ok\n" },
  ]);
  vi.mocked(offlineRender)
    .mockResolvedValueOnce({ ok: true, text: "OFF\n" })
    .mockResolvedValueOnce({ ok: true, text: "ON\n" })
    .mockResolvedValueOnce({ ok: true, text: "MAIN\n" });
  vi.mocked(compareRenders).mockReturnValue({ identical: true });
  return { runner, fs, run, exists, writeFile, env: ENV };
}
