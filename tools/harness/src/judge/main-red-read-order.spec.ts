import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { readMainRed } from "./main-red-read.js";
import { redRunsOf, type RedRun } from "./main-red.js";

vi.mock("./main-red.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./main-red.js")>()),
  redRunsOf: vi.fn(),
}));

const ROOT = "/repo";
const REPO = "corekraft/kore";
const RUN_URL = "https://github.com/corekraft/kore/actions/runs";

type Answer = { code: number; stdout: string; stderr: string };
type Answers = (args: readonly string[]) => Answer | undefined;

const ok = (value: unknown): Answer => ({
  code: 0,
  stdout: JSON.stringify(value),
  stderr: "",
});

function runnerWith(answers: Answers, git: Answers): Runner {
  return {
    run: async (command, args) =>
      (command === "git" ? git(args) : answers(args)) ?? {
        code: 1,
        stdout: "",
        stderr: `no answer for ${args.join(" ")}`,
      },
  };
}

const commitNumber = (sha: string) => Number(sha.slice("sha".length));

function historyWith(
  known: (sha: string) => boolean,
  shallow = false,
): Answers {
  return (args) => {
    if (args[0] === "fetch") {
      return { code: 0, stdout: "", stderr: "" };
    }
    if (args[0] === "rev-parse") {
      return { code: 0, stdout: shallow ? "true\n" : "false\n", stderr: "" };
    }
    if (args[0] === "merge-base") {
      const base = String(args[2]);
      const head = String(args[3]);
      if (!known(base) || !known(head)) {
        return {
          code: 128,
          stdout: "",
          stderr: `fatal: Not a valid commit name ${base}`,
        };
      }
      return {
        code: commitNumber(base) <= commitNumber(head) ? 0 : 1,
        stdout: "",
        stderr: "",
      };
    }
    return undefined;
  };
}

const compareWith = (answer: Answer | undefined) =>
  vi.fn((_args: readonly string[]): Answer | undefined => answer);

function pushRow(id: number, headSha = `sha${id}`) {
  return {
    id,
    status: "completed",
    conclusion: "failure",
    head_sha: headSha,
    html_url: `${RUN_URL}/${id}`,
    run_attempt: 1,
  };
}

function failedRed(id: number, headSha = `sha${id}`): RedRun {
  return {
    run: {
      id,
      status: "completed",
      conclusion: "failure",
      headSha,
      url: `${RUN_URL}/${id}`,
      attempt: 1,
    },
    reason: "failed",
  };
}

const passedFullRuns = (...shas: string[]) =>
  shas.map((headSha, index) => ({
    databaseId: 100 + index,
    headSha,
    status: "completed",
    conclusion: "success",
  }));

function orderRunner(
  pushRows: ReturnType<typeof pushRow>[],
  passed: unknown[],
  git: Answers,
  compare: Answers,
): Runner {
  return runnerWith((args) => {
    if (args[0] === "api" && args[1]?.includes("/compare/")) {
      return compare(args);
    }
    if (args[0] === "api") {
      return ok({ total_count: pushRows.length, workflow_runs: pushRows });
    }
    if (args[0] === "pr") {
      return ok([]);
    }
    if (args.includes("--branch")) {
      return ok(passed);
    }
    return undefined;
  }, git);
}

async function redIdsOf(runner: Runner): Promise<unknown> {
  const result = await readMainRed(runner, ROOT, REPO);
  return result.ok ? result.red.map((red) => red.run.id) : result;
}

beforeEach(() => {
  vi.mocked(redRunsOf).mockReturnValue([]);
});

describe("readMainRed reads the order of commits from the local history", () => {
  it("clears 20 failed runs with 20 passed full runs without a compare call to GitHub", async () => {
    const failed = Array.from({ length: 20 }, (_, index) => index + 1);
    const passed = Array.from({ length: 20 }, (_, index) => `sha${index + 21}`);
    vi.mocked(redRunsOf).mockReturnValue(failed.map((id) => failedRed(id)));
    const compare = compareWith(undefined);
    const runner = orderRunner(
      failed.map((id) => pushRow(id)),
      passedFullRuns(...passed),
      historyWith(() => true),
      compare,
    );
    expect(await redIdsOf(runner)).toEqual([]);
    expect(compare).not.toHaveBeenCalled();
  });

  it("keeps a failed run red, with no compare call, when the local history puts the full run before it", async () => {
    vi.mocked(redRunsOf).mockReturnValue([failedRed(8)]);
    const compare = compareWith(undefined);
    const runner = orderRunner(
      [pushRow(8)],
      passedFullRuns("sha7"),
      historyWith(() => true),
      compare,
    );
    expect(await redIdsOf(runner)).toEqual([8]);
    expect(compare).not.toHaveBeenCalled();
  });

  it("fetches main one time, however many pairs it reads", async () => {
    const failed = [1, 2, 3, 4, 5];
    vi.mocked(redRunsOf).mockReturnValue(failed.map((id) => failedRed(id)));
    const git = vi.fn(historyWith(() => true));
    const runner = orderRunner(
      failed.map((id) => pushRow(id)),
      passedFullRuns("sha6", "sha7", "sha8"),
      git,
      compareWith(undefined),
    );
    await readMainRed(runner, ROOT, REPO);
    expect(
      git.mock.calls
        .filter(([args]) => args[0] === "fetch")
        .map(([args]) => args.join(" ")),
    ).toEqual(["fetch --quiet origin main"]);
  });
});

describe("readMainRed asks GitHub only about what the local history lacks", () => {
  it("asks GitHub only about a full run's commit that the local history lacks", async () => {
    vi.mocked(redRunsOf).mockReturnValue([failedRed(8)]);
    const compare = compareWith({ code: 0, stdout: "ahead\n", stderr: "" });
    const runner = orderRunner(
      [pushRow(8)],
      passedFullRuns("sha9"),
      historyWith((sha) => sha !== "sha9"),
      compare,
    );
    expect(await redIdsOf(runner)).toEqual([]);
    expect(compare.mock.calls.map(([args]) => args[1])).toEqual([
      "repos/corekraft/kore/compare/sha8...sha9",
    ]);
  });

  it("asks GitHub once for each pair of commits, though two failed runs share a commit and a full run repeats", async () => {
    vi.mocked(redRunsOf).mockReturnValue([failedRed(8), failedRed(18, "sha8")]);
    const compare = compareWith({ code: 0, stdout: "behind\n", stderr: "" });
    const runner = orderRunner(
      [pushRow(8), pushRow(18, "sha8")],
      passedFullRuns("sha9", "sha9"),
      historyWith((sha) => sha !== "sha9"),
      compare,
    );
    expect(await redIdsOf(runner)).toEqual([8, 18]);
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it("asks GitHub for each pair of commits when the local history is shallow", async () => {
    vi.mocked(redRunsOf).mockReturnValue([failedRed(8)]);
    const compare = compareWith({ code: 0, stdout: "ahead\n", stderr: "" });
    const git = vi.fn(historyWith(() => true, true));
    const runner = orderRunner(
      [pushRow(8)],
      passedFullRuns("sha9"),
      git,
      compare,
    );
    expect(await redIdsOf(runner)).toEqual([]);
    expect(compare).toHaveBeenCalledTimes(1);
    expect(
      git.mock.calls.filter(([args]) => args[0] === "merge-base"),
    ).toHaveLength(0);
  });
});
