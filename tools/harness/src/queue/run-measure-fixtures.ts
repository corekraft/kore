import { vi } from "vitest";
import type { FileSystem, Runner, RunResult } from "../runtime/index.js";
import { measureRuns } from "./run-measure.js";

export type Raw = Record<string, unknown>;

interface World {
  remaining: number;
  runs: Raw[];
  total: number;
  jobs: Record<number, Raw[]>;
  pulls: { nodes: Raw[]; hasNextPage: boolean }[];
  failRuns?: string;
}

export const REPO = "corekraft/kore";
export const ROOT = "/repo";
export const NOW = new Date("2026-12-20T12:00:00Z");
export const SINCE = "2026-12-19T12:00:00Z";

const stamp = (seconds: number) =>
  new Date(Date.parse("2026-12-20T10:00:00Z") + seconds * 1000)
    .toISOString()
    .replace(".000", "");

export const runRecord = (id: number, file: string, pull: number): Raw => ({
  id,
  path: `.github/workflows/${file}`,
  pull_requests: [{ number: pull }],
});

export const job = (
  name: string,
  queued: number,
  started: number,
  done: number,
  conclusion = "success",
): Raw => ({
  name,
  created_at: stamp(queued),
  started_at: stamp(started),
  completed_at: stamp(done),
  conclusion,
});

export const changed = (
  number: number,
  updated: number,
  paths: string[],
  totalCount = paths.length,
): Raw => ({
  number,
  updatedAt: stamp(updated),
  files: { totalCount, nodes: paths.map((path) => ({ path })) },
});

export const WORKFLOWS: Record<string, string> = {
  "check.yml":
    "on:\n  pull_request:\n  push:\n    branches: [main]\n\njobs:\n  lint:\n    runs-on: ubuntu-latest\n",
  "integration.yml":
    "on:\n  pull_request:\n\nconcurrency:\n  group: integration-${{ github.ref }}\n  cancel-in-progress: true\n\njobs:\n  e2e:\n    runs-on: ubuntu-latest\n",
  "nightly.yml":
    'on:\n  schedule:\n    - cron: "17 3 * * *"\n\nconcurrency:\n  group: nightly\n  cancel-in-progress: false\n\njobs:\n  full:\n    runs-on: ubuntu-latest\n',
  "pr-declaration.yml":
    "on:\n  pull_request:\n    types: [opened]\n\njobs:\n  declare:\n    runs-on: ubuntu-latest\n",
};

export function world(over: Partial<World> = {}): World {
  return {
    remaining: 4000,
    runs: [
      runRecord(1, "check.yml", 7001),
      runRecord(2, "integration.yml", 7001),
      runRecord(3, "check.yml", 7002),
      runRecord(4, "check.yml", 7003),
    ],
    total: 4,
    jobs: {
      1: [
        job("lint", 0, 120, 210),
        job("test", 0, 300, 600),
        job("deploy", 0, 0, 0, "skipped"),
      ],
      2: [job("e2e", 0, 60, 660)],
      3: [job("lint", 3600, 3630, 3660)],
      4: [job("lint", 3600, 3780, 3840)],
    },
    pulls: [
      {
        nodes: [
          changed(7003, 3840, ["tools/harness/src/a.ts"]),
          changed(7002, 3660, ["docs/index.md", "docs/decisions/0001-x.md"]),
        ],
        hasNextPage: true,
      },
      {
        nodes: [changed(7001, 600, ["README.md", ".claude/notes.md"])],
        hasNextPage: false,
      },
    ],
    ...over,
  };
}

const ok = (value: unknown): RunResult => ({
  stdout: JSON.stringify(value),
  stderr: "",
  code: 0,
});

function answer(w: World, args: readonly string[]): RunResult {
  const path = args[1] ?? "";
  if (path === "rate_limit") {
    return ok({ resources: { core: { remaining: w.remaining, reset: 0 } } });
  }
  if (path === "graphql") {
    const later = args.join(" ").includes('after: "c1"');
    const page = w.pulls[later ? 1 : 0] ?? { nodes: [], hasNextPage: false };
    return ok({
      data: {
        repository: {
          pullRequests: {
            nodes: page.nodes,
            pageInfo: { hasNextPage: page.hasNextPage, endCursor: "c1" },
          },
        },
      },
    });
  }
  if (path.startsWith(`repos/${REPO}/actions/runs?`)) {
    if (w.failRuns !== undefined) {
      return { stdout: "", stderr: w.failRuns, code: 1 };
    }
    return ok([{ total_count: w.total, workflow_runs: w.runs }]);
  }
  const jobs = new RegExp(`^repos/${REPO}/actions/runs/(\\d+)/jobs`).exec(path);
  if (jobs !== null) {
    const listed = w.jobs[Number(jobs[1])] ?? [];
    return ok([{ total_count: listed.length, jobs: listed }]);
  }
  return { stdout: "", stderr: `unexpected call ${args.join(" ")}`, code: 1 };
}

export function measure(
  w: World = world(),
  texts: Record<string, string> = WORKFLOWS,
) {
  const runner = vi.fn<Runner["run"]>((_command, args) =>
    Promise.resolve(answer(w, args)),
  );
  const files: Pick<FileSystem, "readdir" | "readFile"> = {
    readdir: vi.fn(() => Promise.resolve(Object.keys(texts))),
    readFile: vi.fn((path: string) =>
      Promise.resolve(texts[path.split("/").at(-1) ?? ""] ?? ""),
    ),
  };
  const result = measureRuns(
    { runner: { run: runner }, files },
    { repo: REPO, root: ROOT, now: NOW },
  );
  return { runner, result };
}

export const callsTo = (
  runner: { mock: { calls: unknown[][] } },
  needle: string,
) =>
  runner.mock.calls.filter(([, args]) =>
    (args as string[]).join(" ").includes(needle),
  );
