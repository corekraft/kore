import { vi } from "vitest";
import { runCommands } from "../evidence/index.js";
import { readManifest, readOverlay, withFlagOn } from "../flag/index.js";
import type { FileSystem, Runner, RunResult } from "../runtime/index.js";
import { checkout, git, gitOut, uncheckout } from "./git-checkout.js";
import { locksAt, offlineRender } from "./offline-render.js";
import type { RehearseRequest } from "./rehearse.js";
import { recordVerdict, type Verdict } from "./rehearsal-outcome.js";

export const ROOT = "/repo";
export const HEAD = "0123456789abcdef0123456789abcdef01234567";
export const MAIN = "fedcba9876543210fedcba9876543210fedcba98";
export const HEAD_DIR = `${ROOT}/.kore/rehearsal/flag-x-head-0123456789ab`;
export const MAIN_DIR = `${ROOT}/.kore/rehearsal/flag-x-main-fedcba987654`;
export const RECORD = `${ROOT}/.kore/rehearsal/flag-x-0123456789ab.json`;
export const KORE = `${ROOT}/tools/kore/dist/src/cli/cli.js`;
export const LOCKS = {
  dir: `${ROOT}/.kore/rehearsal/flag-x-locks-fedcba987654`,
  chart: `${ROOT}/.kore/rehearsal/flag-x-locks-fedcba987654/platform-charts.lock.json`,
  template: `${ROOT}/.kore/rehearsal/flag-x-locks-fedcba987654/template-images.lock.json`,
};
export const OVERLAY = "infra/environments/local/environment.yaml";
export const REQUEST: RehearseRequest = {
  flag: "flag-x",
  tests: ["npx vitest run src/x.spec.ts"],
  root: ROOT,
  at: new Date("2026-11-29T10:00:00.000Z"),
};
export const ENV = { PATH: "/usr/bin", GIT_DIR: "/real/repo/.git" };
const OK: RunResult = { stdout: "", stderr: "", code: 0 };

export interface Options {
  applies?: string[];
  status?: string;
  mainCode?: number;
}

export function passingVerdict(): Verdict {
  return {
    passed: true,
    failures: [],
    path: RECORD,
    comparison: {
      identical: true,
      mainIdentical: true,
      differences: [],
      mainDifferences: [],
      leftOut: [],
    },
    record: {
      flag: "flag-x",
      head: HEAD,
      tests: [],
      offRenderIdentical: true,
      mainRendersIdentical: true,
      offRenderScope: "charts",
      offRenderNote: "The flag-off render comparison covers charts only.",
      offRenderLeftOut: [],
      offRenderLimit: "A field left out is not checked.",
      onRenderOk: true,
      recordedAt: REQUEST.at.toISOString(),
    },
  };
}

export function fsFor() {
  const exists = vi.fn<FileSystem["exists"]>(() => Promise.resolve(true));
  const readFile = vi.fn<FileSystem["readFile"]>(() => Promise.resolve("{}"));
  const writeFile = vi.fn<FileSystem["writeFile"]>(() => Promise.resolve());
  const fs: FileSystem = {
    readLines: vi.fn<FileSystem["readLines"]>(),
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

export function arrange(options: Options = {}) {
  const runner: Runner = { run: vi.fn<Runner["run"]>() };
  const { fs, exists, writeFile } = fsFor();
  vi.mocked(gitOut).mockImplementation((_deps, _root, args) =>
    Promise.resolve(args[0] === "status" ? (options.status ?? "") : HEAD),
  );
  vi.mocked(git).mockImplementation(() =>
    Promise.resolve(
      options.mainCode === undefined || options.mainCode === 0
        ? { ...OK, stdout: `${MAIN}\n` }
        : { stdout: "", stderr: "unknown revision", code: options.mainCode },
    ),
  );
  vi.mocked(checkout).mockResolvedValue(undefined);
  vi.mocked(uncheckout).mockResolvedValue(undefined);
  vi.mocked(recordVerdict).mockResolvedValue(passingVerdict());
  vi.mocked(locksAt).mockReturnValue(LOCKS);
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
    .mockResolvedValueOnce({ ok: true, text: "MAIN\n" })
    .mockResolvedValueOnce({ ok: true, text: "MAIN AGAIN\n" });
  return { runner, fs, exists, writeFile, env: ENV };
}
