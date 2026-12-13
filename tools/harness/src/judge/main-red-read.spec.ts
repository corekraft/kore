import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { readMainRed } from "./main-red-read.js";
import { redRunsOf, repairsOf, type RedRun } from "./main-red.js";

vi.mock("./main-red.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./main-red.js")>()),
  redRunsOf: vi.fn(),
  repairsOf: vi.fn(),
}));
vi.mock("./full-run-args.js", () => ({
  FULL_JOB: "full",
  dispatchedMainRunListArgs: vi.fn(() => ["run", "list", "--branch", "main"]),
  fullRunListArgs: vi.fn(() => ["run", "list"]),
  viewArgs: vi.fn(() => ["run", "view"]),
}));

const ROOT = "/repo";
const REPO = "corekraft/kore";

type Answer = { code: number; stdout: string; stderr: string };
type Answers = (args: readonly string[]) => Answer | undefined;

const ok = (value: unknown): Answer => ({
  code: 0,
  stdout: JSON.stringify(value),
  stderr: "",
});

function ghWith(answers: Answers): Runner {
  return {
    run: async (_command, args) =>
      answers(args) ?? {
        code: 1,
        stdout: "",
        stderr: `no answer for ${args.join(" ")}`,
      },
  };
}

function pushRun(id: number, conclusion: string | null, status = "completed") {
  return {
    id,
    status,
    conclusion,
    head_sha: `sha${id}`,
    html_url: `https://github.com/corekraft/kore/actions/runs/${id}`,
  };
}

function runsPage(total: number, ...runs: ReturnType<typeof pushRun>[]) {
  return { total_count: total, workflow_runs: runs };
}

function redRun(id: number, reason: RedRun["reason"]): RedRun {
  return {
    run: {
      id,
      status: "completed",
      conclusion: "failure",
      headSha: `sha${id}`,
      url: `https://github.com/corekraft/kore/actions/runs/${id}`,
      attempt: 1,
    },
    reason,
  };
}

function redIds(result: Awaited<ReturnType<typeof readMainRed>>) {
  return result.ok ? result.red.map((red) => red.run.id) : result;
}

const repairing = (body: string) =>
  body === "Repairs: 8" ? [8] : ([] as number[]);

beforeEach(() => {
  vi.mocked(redRunsOf).mockReturnValue([]);
  vi.mocked(repairsOf).mockImplementation(repairing);
});

describe("readMainRed", () => {
  it("refuses to read the red state when the run list cannot be read", async () => {
    const runner = ghWith(() => ({
      code: 1,
      stdout: "",
      stderr: "HTTP 503",
    }));
    expect(await readMainRed(runner, ROOT, REPO)).toEqual({
      ok: false,
      error:
        "gh could not list the push runs of check.yml on main: HTTP 503. Check `gh auth status`, then rerun the command.",
    });
  });

  it("refuses a page that holds fewer runs than GitHub reports", async () => {
    const runner = ghWith((args) =>
      args[0] === "api"
        ? ok(runsPage(150, pushRun(9, "success"), pushRun(8, "failure")))
        : undefined,
    );
    expect((await readMainRed(runner, ROOT, REPO)).ok).toBe(false);
  });

  it("reads a run that is still running as red", async () => {
    vi.mocked(redRunsOf).mockReturnValue([redRun(8, "running")]);
    const runner = ghWith((args) =>
      args[0] === "api"
        ? ok(runsPage(1, pushRun(8, null, "in_progress")))
        : undefined,
    );
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([8]);
  });

  it("clears a failed run once a rerun of it passed", async () => {
    vi.mocked(redRunsOf).mockReturnValue([]);
    const runner = ghWith((args) =>
      args[0] === "api" ? ok(runsPage(1, pushRun(8, "success"))) : undefined,
    );
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([]);
  });

  it("does not clear a failed run with a later green push run", async () => {
    vi.mocked(redRunsOf).mockReturnValue([redRun(8, "failed")]);
    const runner = ghWith((args) => {
      if (args[0] === "api") {
        return ok(runsPage(2, pushRun(9, "success"), pushRun(8, "failure")));
      }
      return args[0] === "pr" || args.includes("--branch") ? ok([]) : undefined;
    });
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([8]);
  });
});

const PASSED_FULL_RUN = {
  databaseId: 50,
  headSha: "sha9",
  status: "completed",
  conclusion: "success",
};

function dispatchRunner(
  compare: Answer | undefined,
  dispatched: unknown[] = [PASSED_FULL_RUN],
): Runner {
  return ghWith((args) => {
    if (args[0] === "api" && args[1]?.includes("/compare/")) {
      return compare;
    }
    if (args[0] === "api") {
      return ok(runsPage(1, pushRun(8, "failure")));
    }
    if (args[0] === "pr") {
      return ok([]);
    }
    if (args.includes("--branch")) {
      return ok(dispatched);
    }
    return undefined;
  });
}

describe("readMainRed clears a failed run with a full run dispatched on main", () => {
  beforeEach(() => {
    vi.mocked(redRunsOf).mockReturnValue([redRun(8, "failed")]);
  });

  it("clears a failed run once a passed full run dispatched on main is ahead of its commit", async () => {
    const runner = dispatchRunner({ code: 0, stdout: "ahead\n", stderr: "" });
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([]);
  });

  it("clears a failed run once a passed full run dispatched on main has the same commit", async () => {
    const runner = dispatchRunner({
      code: 0,
      stdout: "identical\n",
      stderr: "",
    });
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([]);
  });

  it("keeps a failed run red when the passed full run is before its commit", async () => {
    const runner = dispatchRunner({ code: 0, stdout: "behind\n", stderr: "" });
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([8]);
  });

  it("keeps a failed run red when the compare of the full run fails", async () => {
    const runner = dispatchRunner(undefined);
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([8]);
  });

  it("keeps a failed run red when the dispatched full run did not pass", async () => {
    const runner = dispatchRunner({ code: 0, stdout: "ahead\n", stderr: "" }, [
      {
        databaseId: 50,
        headSha: "sha9",
        status: "completed",
        conclusion: "failure",
      },
    ]);
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([8]);
  });

  it("refuses to read the red state when the dispatched full runs cannot be listed", async () => {
    const runner = ghWith((args) => {
      if (args[0] === "api") {
        return ok(runsPage(1, pushRun(8, "failure")));
      }
      if (args[0] === "pr") {
        return ok([]);
      }
      if (args.includes("--branch")) {
        return { code: 1, stdout: "", stderr: "HTTP 502" };
      }
      return undefined;
    });
    expect((await readMainRed(runner, ROOT, REPO)).ok).toBe(false);
  });
});

describe("readMainRed clears a red run only through a repair", () => {
  function repairRunner(conclusion: string): Runner {
    return ghWith((args) => {
      if (args[0] === "api") {
        return ok(runsPage(1, pushRun(8, "failure")));
      }
      if (args[0] === "pr") {
        return ok([{ number: 43, body: "Repairs: 8", headRefOid: "h43" }]);
      }
      if (args[1] === "list") {
        return ok([{ databaseId: 99, headSha: "h43", status: "completed" }]);
      }
      return ok({ jobs: [{ name: "full", conclusion }] });
    });
  }

  it("clears a failed run that a merged repair names when its head's full run passed", async () => {
    vi.mocked(redRunsOf).mockReturnValue([redRun(8, "failed")]);
    expect(
      redIds(await readMainRed(repairRunner("success"), ROOT, REPO)),
    ).toEqual([]);
  });

  it("keeps a failed run red when the full run of its repair head did not pass", async () => {
    vi.mocked(redRunsOf).mockReturnValue([redRun(8, "failed")]);
    expect(
      redIds(await readMainRed(repairRunner("failure"), ROOT, REPO)),
    ).toEqual([8]);
  });

  it("clears a run with an unknown conclusion that a merged repair names", async () => {
    vi.mocked(redRunsOf).mockReturnValue([redRun(8, "unknown")]);
    expect(
      redIds(await readMainRed(repairRunner("success"), ROOT, REPO)),
    ).toEqual([]);
  });
});
