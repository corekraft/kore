import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { ANSWER_COMMAND, applyAnswer } from "./answer.js";
import type { AnswerReject } from "./answer-reject.js";

const DECISION = 2300;
const REPO = "corekraft/kore";
const CWD = "/work/issue-2300";
const URL = "https://github.com/corekraft/kore/issues/2300#issuecomment-1";
const DECISION_COMMENT = `sender: the main session (${ANSWER_COMMAND})\nRejected: the decision closes as not planned.\nAffected, not unblocked: 2 open issues transitively: #2301, #2302.\nSent to triage: #2301.`;
const NOTICE = `sender: the main session (${ANSWER_COMMAND})\nRejected: #2300 (Which store holds the backups?) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.`;
const OTHER_NOTICE = `sender: the main session (${ANSWER_COMMAND})\nRejected: #2999 (Which store?) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.`;

const REJECT: AnswerReject = {
  outcome: "reject",
  issue: DECISION,
  comment: DECISION_COMMENT,
  dependents: [2301, 2302],
  direct: [2301],
  notice: NOTICE,
};

const VIEW_ARGS = [
  "issue",
  "view",
  "2301",
  "--repo",
  REPO,
  "--json",
  "comments,labels",
];

function ok(stdout = "") {
  return { stdout, stderr: "", code: 0 };
}

function failed(stderr: string) {
  return { stdout: "", stderr, code: 1 };
}

/** The gh read of one dependent: its comments' bodies and its label names. */
function viewOf(comments: readonly string[], labels: readonly string[]) {
  return ok(
    JSON.stringify({
      comments: comments.map((body) => ({
        body,
        createdAt: "2026-11-29T10:00:00Z",
      })),
      labels: labels.map((name) => ({ name })),
    }),
  );
}

function runnerWith(...results: ReturnType<typeof ok>[]) {
  const run = vi.fn<Runner["run"]>();
  for (const result of results) {
    run.mockResolvedValueOnce(result);
  }
  const runner: Runner = { run };
  return { run, runner };
}

describe("applyAnswer rejects a decision: it notices and labels each direct dependent, then closes as not planned", () => {
  it("posts the decision comment, notices and labels the direct dependent, then closes with the not-planned reason", async () => {
    const { run, runner } = runnerWith(
      ok(`${URL}\n`),
      viewOf([], []),
      ok(URL),
      ok(),
      ok(),
    );

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(run.mock.calls).toEqual([
      [
        "gh",
        ["issue", "comment", "2300", "--repo", REPO, "--body-file", "-"],
        { cwd: CWD, input: DECISION_COMMENT },
      ],
      ["gh", VIEW_ARGS, { cwd: CWD }],
      [
        "gh",
        ["issue", "comment", "2301", "--repo", REPO, "--body-file", "-"],
        { cwd: CWD, input: NOTICE },
      ],
      [
        "gh",
        [
          "issue",
          "edit",
          "2301",
          "--repo",
          REPO,
          "--add-label",
          "needs-triage",
        ],
        { cwd: CWD },
      ],
      [
        "gh",
        ["issue", "close", "2300", "--repo", REPO, "--reason", "not planned"],
        { cwd: CWD },
      ],
    ]);
    expect(result).toEqual({ ok: true, commentUrl: URL });
  });
});

describe("applyAnswer's rerun adds nothing that is already on the dependent", () => {
  it("a rerun finds the notice and the label already on the dependent, so it only closes", async () => {
    const { run, runner } = runnerWith(
      viewOf([NOTICE], ["needs-triage"]),
      ok(),
    );

    const result = await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...REJECT, comment: undefined },
    );

    expect(run.mock.calls).toEqual([
      ["gh", VIEW_ARGS, { cwd: CWD }],
      [
        "gh",
        ["issue", "close", "2300", "--repo", REPO, "--reason", "not planned"],
        { cwd: CWD },
      ],
    ]);
    expect(result).toEqual({ ok: true, commentUrl: undefined });
  });
});

describe("applyAnswer adds only the notice or the label a dependent lacks", () => {
  it("a dependent with the notice but no label gets only the label", async () => {
    const { run, runner } = runnerWith(viewOf([NOTICE], []), ok(), ok());

    await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...REJECT, comment: undefined },
    );

    expect(run.mock.calls.map((call) => call[1].slice(0, 2))).toEqual([
      ["issue", "view"],
      ["issue", "edit"],
      ["issue", "close"],
    ]);
  });

  it("a dependent with the label but no notice gets only the notice", async () => {
    const { run, runner } = runnerWith(
      viewOf([], ["needs-triage"]),
      ok(),
      ok(),
    );

    await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...REJECT, comment: undefined },
    );

    expect(run.mock.calls.map((call) => call[1].slice(0, 2))).toEqual([
      ["issue", "view"],
      ["issue", "comment"],
      ["issue", "close"],
    ]);
  });
});

describe("applyAnswer counts only this decision's signed notice", () => {
  it("a notice on another decision does not count as this decision's notice", async () => {
    const { run, runner } = runnerWith(
      viewOf([OTHER_NOTICE], ["needs-triage"]),
      ok(),
      ok(),
    );

    await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...REJECT, comment: undefined },
    );

    expect(run.mock.calls[1]).toEqual([
      "gh",
      ["issue", "comment", "2301", "--repo", REPO, "--body-file", "-"],
      { cwd: CWD, input: NOTICE },
    ]);
  });

  it("a notice a person wrote without a sender line does not count, so the dependent is noticed", async () => {
    const unsigned = NOTICE.split("\n").slice(1).join("\n");
    const { run, runner } = runnerWith(
      viewOf([unsigned], ["needs-triage"]),
      ok(),
      ok(),
    );

    await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...REJECT, comment: undefined },
    );

    expect(run.mock.calls[1]?.[1].slice(0, 2)).toEqual(["issue", "comment"]);
  });
});

describe("applyAnswer stops on the first failed step and names the rerun", () => {
  it("a failed decision comment closes nothing and touches no dependent", async () => {
    const { run, runner } = runnerWith(failed("boom"));

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(run).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      ok: false,
      error:
        "gh issue comment failed for #2300: boom. Check `gh auth status`, then rerun; nothing was closed.",
    });
  });

  it("a failed read of a dependent stops before the close, and the rerun posts nothing twice", async () => {
    const { run, runner } = runnerWith(ok(`${URL}\n`), failed("rate limited"));

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(run).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      ok: false,
      error:
        "gh issue view failed for #2301: rate limited. Nothing is closed; rerun the answer, which posts nothing twice.",
    });
  });
});

describe("applyAnswer stops before the close on a failed notice or label", () => {
  it("a failed notice stops before the label and the close", async () => {
    const { run, runner } = runnerWith(
      ok(`${URL}\n`),
      viewOf([], []),
      failed("boom"),
    );

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(run).toHaveBeenCalledTimes(3);
    expect(result).toEqual({
      ok: false,
      error:
        "gh issue comment failed for #2301: boom. Nothing is closed; rerun the answer, which posts nothing twice.",
    });
  });

  it("a failed label stops before the close", async () => {
    const { run, runner } = runnerWith(
      ok(`${URL}\n`),
      viewOf([], []),
      ok(URL),
      failed("boom"),
    );

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(run).toHaveBeenCalledTimes(4);
    expect(result).toEqual({
      ok: false,
      error:
        "gh issue edit failed for #2301: boom. Nothing is closed; rerun the answer, which posts nothing twice.",
    });
  });

  it("a failed close after the notices names the rerun, which closes without posting anything new", async () => {
    const { runner } = runnerWith(
      ok(`${URL}\n`),
      viewOf([], []),
      ok(URL),
      ok(),
      failed("rate limited"),
    );

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(result).toEqual({
      ok: false,
      error:
        "gh issue close failed for #2300: rate limited. Rerun the answer: it closes the issue and posts nothing new.",
    });
  });

  it("a reject with no dependent and no new comment only closes the issue as not planned", async () => {
    const { run, runner } = runnerWith(ok());

    const result = await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...REJECT, comment: undefined, dependents: [], direct: [] },
    );

    expect(run.mock.calls).toEqual([
      [
        "gh",
        ["issue", "close", "2300", "--repo", REPO, "--reason", "not planned"],
        { cwd: CWD },
      ],
    ]);
    expect(result).toEqual({ ok: true, commentUrl: undefined });
  });
});
