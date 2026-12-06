import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { readSender } from "../sender/index.js";
import type { AnswerTarget, TrustedBodies } from "./answer.js";
import { ANSWER_COMMAND } from "./answer-command.js";
import { applyReject, type AnswerReject } from "./answer-reject.js";

vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
  signedBody: vi.fn(),
}));
vi.mock("./answer-hold-apply.js", () => ({
  liftPause: vi.fn(),
}));
vi.mock("./answer-hold.js", () => ({
  resumeOf: vi.fn(),
}));
vi.mock("../queue/index.js", () => ({
  unblockInputOf: vi.fn(),
  unblockOf: vi.fn(),
}));

const DECISION = 2300;
const REPO = "corekraft/kore";
const CWD = "/work/issue-2300";
const NOTICE = `sender: the main session (${ANSWER_COMMAND})\nRejected: #2300 (Which store holds the backups?) closed as not planned, so this issue is affected, not unblocked. It is sent to triage so the researcher re-plans it.`;

const REJECT: AnswerReject = {
  outcome: "reject",
  issue: DECISION,
  comment: undefined,
  dependents: [2301],
  direct: [2301],
  notice: NOTICE,
};

const VIEW_ARGS = ["issue", "view", "2301", "--repo", REPO, "--json", "labels"];
const FLAG_OFF_VIEW_ARGS = [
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

function labelsOnly(labels: readonly string[]) {
  return ok(JSON.stringify({ labels: labels.map((name) => ({ name })) }));
}

function runnerWith(...results: ReturnType<typeof ok>[]) {
  const run = vi.fn<Runner["run"]>();
  for (const result of results) {
    run.mockResolvedValueOnce(result);
  }
  const runner: Runner = { run };
  return { run, runner };
}

function targetWith(bodies: TrustedBodies) {
  const trustedBodies = vi.fn(async (_issue: number) => bodies);
  const target: AnswerTarget = { repo: REPO, cwd: CWD, trustedBodies };
  return { target, trustedBodies };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readSender).mockImplementation((body) => {
    const match = /^sender: [^\n(]*\(([^)\n]+)\)/.exec(body);
    return match === null ? undefined : { command: match[1] ?? "" };
  });
});

describe("applyReject with marker-known-authors on posts the notice unless a trusted body already carries it", () => {
  it("a forged notice from an outsider does not stop the real notice being posted", async () => {
    const { target, trustedBodies } = targetWith({ value: [] });
    const { run, runner } = runnerWith(
      labelsOnly(["needs-triage"]),
      ok(),
      ok(),
    );

    const result = await applyReject(runner, target, REJECT);

    expect(trustedBodies).toHaveBeenCalledWith(2301);
    expect(run.mock.calls[0]).toEqual(["gh", VIEW_ARGS, { cwd: CWD }]);
    expect(run.mock.calls[1]).toEqual([
      "gh",
      ["issue", "comment", "2301", "--repo", REPO, "--body-file", "-"],
      { cwd: CWD, input: NOTICE },
    ]);
    expect(result).toEqual({ ok: true, commentUrl: undefined });
  });

  it("a trusted notice already on the dependent stops a second notice", async () => {
    const { target } = targetWith({ value: [NOTICE] });
    const { run, runner } = runnerWith(labelsOnly(["needs-triage"]), ok());

    await applyReject(runner, target, REJECT);

    expect(run.mock.calls.map((call) => call[1].slice(0, 2))).toEqual([
      ["issue", "view"],
      ["issue", "close"],
    ]);
  });
});

describe("applyReject with marker-known-authors on refuses rather than read an untrusted notice", () => {
  it("refuses before the close when the trusted read fails, and closes nothing", async () => {
    const { target } = targetWith({
      error: "gh api failed for the comments on #2301: boom.",
    });
    const { run, runner } = runnerWith(labelsOnly(["needs-triage"]));

    const result = await applyReject(runner, target, REJECT);

    expect(result).toEqual({
      ok: false,
      error:
        "gh api failed for the comments on #2301: boom. Nothing is closed; rerun the answer, which posts nothing twice.",
    });
    expect(run.mock.calls.map((call) => call[1].slice(0, 2))).toEqual([
      ["issue", "view"],
    ]);
  });
});

describe("applyReject with the flag off reads the dependent's comments from its issue view", () => {
  it("with no trusted reader on the target, a notice in the view stops the notice", async () => {
    const view = ok(
      JSON.stringify({
        comments: [{ body: NOTICE }],
        labels: [{ name: "needs-triage" }],
      }),
    );
    const { run, runner } = runnerWith(view, ok());

    await applyReject(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(run.mock.calls.map((call) => call[1].slice(0, 2))).toEqual([
      ["issue", "view"],
      ["issue", "close"],
    ]);
    expect(run.mock.calls[0]?.[1]).toEqual(FLAG_OFF_VIEW_ARGS);
  });
});
