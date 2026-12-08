import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner, RunOptions, RunResult } from "../runtime/index.js";
import {
  k3dImageImportArgs,
  localDockerBuildArgs,
  newRunTag,
} from "./local-image-args.js";
import { requireK3d } from "./local-publish.js";
import { buildAppImages } from "./app-image-build.js";

export const source = "/src/undercurrent";
export const commit = "a".repeat(40);
export const runTag = "kore-local-test";
export const frontendTag = `kore-local/undercurrent-frontend:${runTag}`;
export const bffTag = `kore-local/undercurrent-bff:${runTag}`;
export const javaCommand = "java -version";
export const javaTwentyFive = 'openjdk version "25.0.2" 2025-01-21';
export const origin = "https://github.com/corekraft/undercurrent.git";
export const gradlew = `${source}/bff/gradlew`;

export type Reply = RunResult | Error;

export interface Call {
  command: string;
  args: readonly string[];
  options: RunOptions | undefined;
}

export interface FakeRunner {
  runner: Runner;
  calls: Call[];
}

export const repository = {} as Repository;

export function ok(stdout = ""): RunResult {
  return { stdout, stderr: "", code: 0 };
}

export function healthyReplies(folder: string = source): Record<string, Reply> {
  return {
    [`git -C ${folder} remote get-url origin`]: ok(`${origin}\n`),
    [`git -C ${folder} status --porcelain`]: ok(""),
    [`git -C ${folder} rev-parse HEAD`]: ok(`${commit}\n`),
    [`git -C ${folder} fetch origin main`]: ok(""),
    [`git -C ${folder} merge-base --is-ancestor ${commit} FETCH_HEAD`]: ok(""),
    [javaCommand]: { stdout: "", stderr: `${javaTwentyFive}\n`, code: 0 },
  };
}

export function fakeRunner(replies: Record<string, Reply>): FakeRunner {
  const calls: Call[] = [];
  const runner: Runner = {
    run: async (command, args, options) => {
      calls.push({ command, args, options });
      const reply = replies[[command, ...args].join(" ")] ?? ok();
      if (reply instanceof Error) {
        throw reply;
      }
      return reply;
    },
  };
  return { runner, calls };
}

export function lines(calls: Call[]): string[] {
  return calls.map(({ command, args }) => [command, ...args].join(" "));
}

export function startedBuildTool(calls: Call[]): boolean {
  return calls.some(
    ({ command }) =>
      command === "docker" || command === "k3d" || command === gradlew,
  );
}

export function k3dSettings(servers: number, agents: number) {
  return {
    clusterName: "kore-local",
    serviceCidr: "10.43.0.0/16",
    ports: [],
    servers,
    agents,
  };
}

export function resetMocks(): void {
  vi.resetAllMocks();
  vi.mocked(requireK3d).mockReturnValue(k3dSettings(1, 0));
  vi.mocked(newRunTag).mockReturnValue(runTag);
  vi.mocked(localDockerBuildArgs).mockImplementation((path, tag) => [
    "build",
    "--path",
    path,
    "--tag",
    tag,
  ]);
  vi.mocked(k3dImageImportArgs).mockImplementation((cluster, tag) => [
    "image",
    "import",
    tag,
    "--cluster",
    cluster,
  ]);
}

export function build(
  runner: Runner,
  overrides: {
    service?: string;
    commit?: string;
    env?: NodeJS.ProcessEnv;
    source?: string;
  } = {},
) {
  return buildAppImages({
    repository,
    runner,
    service: overrides.service ?? "undercurrent",
    source: overrides.source ?? source,
    commit: overrides.commit ?? commit,
    env: overrides.env ?? {},
  });
}
