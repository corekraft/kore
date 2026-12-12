import { describe, expect, it } from "vitest";
import type { Runner } from "../runtime/index.js";
import { readMainRed } from "./main-red-read.js";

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
      answers(args) ?? { code: 1, stdout: "", stderr: `no answer for ${args}` },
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

function redIds(result: Awaited<ReturnType<typeof readMainRed>>) {
  return result.ok ? result.red.map((red) => red.run.id) : result;
}

const noRepairs = (args: readonly string[]) =>
  args[0] === "pr" ? ok([]) : undefined;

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
    const result = await readMainRed(runner, ROOT, REPO);
    expect(result.ok).toBe(false);
  });

  it("clears a failed run once a rerun of it passed", async () => {
    const runner = ghWith((args) =>
      args[0] === "api" ? ok(runsPage(1, pushRun(8, "success"))) : undefined,
    );
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([]);
  });

  it("does not clear a failed run with a later green push run", async () => {
    const runner = ghWith((args) => {
      if (args[0] === "api") {
        return ok(runsPage(2, pushRun(9, "success"), pushRun(8, "failure")));
      }
      return noRepairs(args);
    });
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([8]);
  });

  it("keeps a run that is still running red", async () => {
    const runner = ghWith((args) =>
      args[0] === "api"
        ? ok(runsPage(1, pushRun(8, null, "in_progress")))
        : undefined,
    );
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([8]);
  });
});

describe("readMainRed clears a failed run only through a repair", () => {
  it("clears a failed run that a merged repair names when its head's full run passed", async () => {
    const runner = ghWith((args) => {
      if (args[0] === "api") {
        return ok(runsPage(1, pushRun(8, "failure")));
      }
      if (args[0] === "pr") {
        return ok([{ number: 43, body: "Repairs: 8", headRefOid: "h43" }]);
      }
      if (args[1] === "list") {
        return ok([{ databaseId: 99, headSha: "h43", status: "completed" }]);
      }
      return ok({ jobs: [{ name: "full", conclusion: "success" }] });
    });
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([]);
  });

  it("keeps a failed run red when the full run of its repair head did not pass", async () => {
    const runner = ghWith((args) => {
      if (args[0] === "api") {
        return ok(runsPage(1, pushRun(8, "failure")));
      }
      if (args[0] === "pr") {
        return ok([{ number: 43, body: "Repairs: 8", headRefOid: "h43" }]);
      }
      if (args[1] === "list") {
        return ok([{ databaseId: 99, headSha: "h43", status: "completed" }]);
      }
      return ok({ jobs: [{ name: "full", conclusion: "failure" }] });
    });
    expect(redIds(await readMainRed(runner, ROOT, REPO))).toEqual([8]);
  });
});
