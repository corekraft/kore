import { vi } from "vitest";
import type { CliDeps, RunOptions } from "../runtime/index.js";
import type { BudgetReport } from "./test-budget-reporter.js";
import type { HookContext, HookResult } from "./io.js";

export const ROOT = "/repo";
export const SRC = `${ROOT}/tools/kore/src`;

export interface Case {
  title: string;
  duration: number;
}
export interface Spec {
  path: string;
  cases: Case[];
  ms?: number;
}

export function reportOf(
  specs: Spec[],
  runMs?: number,
  workers?: number,
): string {
  const files = specs.map(({ path, cases, ms }) => ({
    name: `${SRC}/${path}`,
    ms: ms ?? cases.reduce((sum, c) => sum + c.duration, 0),
    tests: cases.map((c) => ({ name: c.title, ms: c.duration })),
  }));
  const report: BudgetReport = {
    runMs: runMs ?? files.reduce((sum, f) => sum + f.ms, 0),
    ...(workers === undefined ? {} : { workers }),
    files,
  };
  return JSON.stringify(report);
}

export interface RerunAnswer {
  code: number;
  json?: string;
}

export interface World {
  files: Record<string, string>;
  rerun?: (args: readonly string[]) => RerunAnswer;
  env?: Record<string, string | undefined>;
}

const OUTPUT_FLAG = "--outputFile=";

const notUsed = (): never => {
  throw new Error("not used by the test-budget hook");
};

export function fsError(code: string, path: string): Error {
  return Object.assign(new Error(`${code}: ${path}`), { code });
}

export function gitAnswer(args: readonly string[]) {
  if (args.includes("--show-toplevel")) {
    return { code: 0, stderr: "", stdout: `${ROOT}\n` };
  }
  if (args.includes("--git-common-dir")) {
    return { code: 0, stderr: "", stdout: `${ROOT}/.git\n` };
  }
  return { code: 0, stderr: "", stdout: "" };
}

export function depsOf({ files, rerun, env }: World) {
  const out: string[] = [];
  const err: string[] = [];
  const run = vi.fn(
    async (command: string, args: readonly string[], _options?: RunOptions) => {
      const output = args.find((arg) => arg.startsWith(OUTPUT_FLAG));
      if (command !== "npx" || output === undefined || rerun === undefined) {
        return gitAnswer(args);
      }
      const answer = rerun(args);
      if (answer.json !== undefined) {
        files[output.slice(OUTPUT_FLAG.length)] = answer.json;
      }
      return { code: answer.code, stderr: "", stdout: "" };
    },
  );
  const deps: CliDeps = {
    runner: { run },
    clock: { now: vi.fn(notUsed), sleep: vi.fn(notUsed) },
    ids: { next: vi.fn(notUsed) },
    env: env ?? {},
    stdin: vi.fn(notUsed),
    root: vi.fn(async () => ROOT),
    fs: {
      readLines: vi.fn(),
      readFile: vi.fn(async (path: string) => {
        const text = files[path];
        if (text === undefined) {
          throw fsError("ENOENT", path);
        }
        return text;
      }),
      writeFile: vi.fn(notUsed),
      createFile: vi.fn(notUsed),
      appendFile: vi.fn(notUsed),
      remove: vi.fn(async (path: string) => {
        delete files[path];
      }),
      readlink: vi.fn(notUsed),
      hasGlobMatch: vi.fn(notUsed),
      mtimeMs: vi.fn(notUsed),
      readHead: vi.fn(notUsed),
      readFrom: vi.fn(notUsed),
      exists: vi.fn(
        async (path: string) => path in files || `${path}/` in files,
      ),
      isDirectory: vi.fn(async (path: string) => `${path}/` in files),
      readdir: vi.fn(async (path: string) =>
        Object.keys(files)
          .filter((file) => file.startsWith(`${path}/`))
          .map((file) => file.slice(path.length + 1).split("/")[0] ?? "")
          .filter((name, i, all) => name !== "" && all.indexOf(name) === i),
      ),
    },
    cwd: `${ROOT}/tools/kore`,
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  };
  return { deps, run, out: () => out.join(""), err: () => err.join("") };
}

export type Handler = (context: HookContext) => Promise<HookResult>;

export function callHandler(
  handler: Handler,
  deps: CliDeps,
  options: Record<string, string | boolean>,
): Promise<HookResult> {
  return handler({ deps, options, operand: undefined, payload: undefined });
}

export async function runHook(
  handler: Handler,
  world: World,
  specs: Spec[],
  options: Record<string, string | boolean> = {},
  timing: { runMs?: number; workers?: number } = {},
) {
  const { deps, run } = depsOf({
    files: {
      ...world.files,
      [`${ROOT}/report.json`]: reportOf(specs, timing.runMs, timing.workers),
    },
    ...(world.rerun === undefined ? {} : { rerun: world.rerun }),
    ...(world.env === undefined ? {} : { env: world.env }),
  });
  const result = await callHandler(handler, deps, {
    package: "tools/kore",
    report: `${ROOT}/report.json`,
    ...options,
  });
  return {
    code: result.code ?? 0,
    out: result.stdout ?? "",
    err: result.stderr ?? "",
    calls: run.mock.calls,
  };
}

export const REPO: World = {
  files: {
    [`${SRC}/security/`]: "",
    [`${SRC}/security/scan.ts`]: "",
    [`${SRC}/security/scan.spec.ts`]: "",
    [`${SRC}/security/old.ts`]: "",
    [`${SRC}/security/old.spec.ts`]: "",
    [`${SRC}/security/unconverted.txt`]: "old.ts\n",
  },
};

export const one = (
  path: string,
  title: string,
  duration: number,
  ms?: number,
): Spec => ({
  path,
  cases: [{ title, duration }],
  ...(ms === undefined ? {} : { ms }),
});

export const withList = (text: string): World => ({
  files: { ...REPO.files, [`${SRC}/security/unconverted.txt`]: text },
});

export const twoDomains = (lists: Record<string, string>): World => ({
  files: {
    [`${SRC}/security/`]: "",
    [`${SRC}/security/scan.ts`]: "",
    [`${SRC}/images/`]: "",
    [`${SRC}/images/pin.ts`]: "",
    [`${SRC}/images/pin2.ts`]: "",
    ...Object.fromEntries(
      Object.entries(lists).map(([domain, text]) => [
        `${SRC}/${domain}/unconverted.txt`,
        text,
      ]),
    ),
  },
});

export function runFiles(
  handler: Handler,
  files: World["files"],
  report = `${ROOT}/report.json`,
) {
  const { deps } = depsOf({ files: { ...REPO.files, ...files } });
  return {
    deps,
    result: () => callHandler(handler, deps, { package: "tools/kore", report }),
  };
}
