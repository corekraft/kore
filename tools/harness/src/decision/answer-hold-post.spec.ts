import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import type { AnswerLabels } from "./answer-hold.js";
import { applyLabels } from "./answer-hold-apply.js";
import { ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL } from "./answer-labels.js";

// applyLabels posts a hold's comment, then labels the decision. Its collaborators are the runner and the
// constants, so no module is mocked; editLabels is the apply module's own function and runs for real.

const DECISION = 2300;
const REPO = "corekraft/kore";
const CWD = "/work/issue-2300";
const URL = "https://github.com/corekraft/kore/issues/2300#issuecomment-2";
const COMMENT =
  "sender: the main session (decision answer)\nHeld: the decision is a one-way wait.";
const SHAPE_LABEL = "shape:decision";
const EDIT_ARGS = ["issue", "edit", "2300", "--repo", REPO];

function ok(stdout = "") {
  return { stdout, stderr: "", code: 0 };
}

function failed(stderr: string) {
  return { stdout: "", stderr, code: 1 };
}

function listOf(...names: string[]) {
  return ok(JSON.stringify(names.map((name) => ({ name }))));
}

function runnerWith(...results: ReturnType<typeof ok>[]) {
  const run = vi.fn<Runner["run"]>();
  for (const result of results) {
    run.mockResolvedValueOnce(result);
  }
  const runner: Runner = { run };
  return { runner, run };
}

function labelOf(outcome: Partial<AnswerLabels>): AnswerLabels {
  return {
    outcome: "labels",
    issue: DECISION,
    comment: undefined,
    add: [],
    remove: [],
    message: "the message",
    ...outcome,
  };
}

describe("applyLabels posts a hold's comment, then labels the decision", () => {
  it("a hold posts its comment with the body on stdin, then edits the labels", async () => {
    const { runner, run } = runnerWith(ok(URL), ok());

    expect(
      await applyLabels(
        runner,
        { repo: REPO, cwd: CWD },
        labelOf({
          comment: COMMENT,
          remove: [PAUSED_DECISION_LABEL],
        }),
      ),
    ).toEqual({ ok: true, commentUrl: URL });
    expect(run.mock.calls).toEqual([
      [
        "gh",
        ["issue", "comment", "2300", "--repo", REPO, "--body-file", "-"],
        { cwd: CWD, input: COMMENT },
      ],
      [
        "gh",
        [...EDIT_ARGS, "--remove-label", PAUSED_DECISION_LABEL],
        { cwd: CWD },
      ],
    ]);
  });

  it("a question labels the decision and posts no comment at all", async () => {
    const { runner, run } = runnerWith(listOf(SHAPE_LABEL), ok(), ok());

    expect(
      await applyLabels(
        runner,
        { repo: REPO, cwd: CWD },
        labelOf({ add: [PAUSED_DECISION_LABEL] }),
      ),
    ).toEqual({ ok: true, commentUrl: undefined });
    expect(run.mock.calls.some(([, args]) => args.includes("comment"))).toBe(
      false,
    );
  });

  it("a failed comment labels nothing and names the next step", async () => {
    const { runner, run } = runnerWith(failed("gateway"));

    expect(
      await applyLabels(
        runner,
        { repo: REPO, cwd: CWD },
        labelOf({ comment: COMMENT, add: [ONE_WAY_WAIT_LABEL] }),
      ),
    ).toEqual({
      ok: false,
      error:
        "gh issue comment failed for #2300: gateway. Check `gh auth status`, then rerun; nothing was labelled.",
    });
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("applyLabels names the rerun when the label edit fails after the comment", () => {
  it("a failed label edit after the comment names the rerun, which posts nothing twice", async () => {
    const { runner } = runnerWith(
      ok(URL),
      listOf(SHAPE_LABEL),
      ok(),
      failed("nope"),
    );

    expect(
      await applyLabels(
        runner,
        { repo: REPO, cwd: CWD },
        labelOf({ comment: COMMENT, add: [ONE_WAY_WAIT_LABEL] }),
      ),
    ).toEqual({
      ok: false,
      error:
        "gh issue edit failed for #2300: nope. Check `gh auth status`, then rerun the answer: it posts nothing twice and finishes the label edit.",
    });
  });
});
