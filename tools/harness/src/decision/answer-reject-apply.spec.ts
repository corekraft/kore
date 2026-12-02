import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { readSender } from "../sender/index.js";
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

/** The gh read of one dependent: its comments' bodies and its label names. */
function viewOf(comments: readonly string[], labels: readonly string[]) {
  return ok(
    JSON.stringify({
      comments: comments.map((body) => ({ body })),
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

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readSender).mockImplementation((body) => {
    const match = /^sender: [^\n(]*\(([^)\n]+)\)/.exec(body);
    return match === null ? undefined : { command: match[1] ?? "" };
  });
});

describe("applyReject rejects a decision: it notices and labels each direct dependent, then closes as not planned", () => {
  it("posts the decision comment, notices and labels the direct dependent, then closes with the not-planned reason", async () => {
    const { run, runner } = runnerWith(
      ok(`${URL}\n`),
      viewOf([], []),
      ok(URL),
      ok(),
      ok(),
    );

    const result = await applyReject(runner, { repo: REPO, cwd: CWD }, REJECT);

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

describe("applyReject's rerun adds nothing that is already on the dependent", () => {
  it("a rerun finds the notice and the label already on the dependent, so it only closes", async () => {
    const { run, runner } = runnerWith(
      viewOf([NOTICE], ["needs-triage"]),
      ok(),
    );

    const result = await applyReject(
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

describe("applyReject adds only the notice or the label a dependent lacks", () => {
  it("a dependent with the notice but no label gets only the label", async () => {
    const { run, runner } = runnerWith(viewOf([NOTICE], []), ok(), ok());

    await applyReject(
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

    await applyReject(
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

describe("applyReject counts only this decision's signed notice", () => {
  it("a notice on another decision does not count as this decision's notice", async () => {
    const { run, runner } = runnerWith(
      viewOf([OTHER_NOTICE], ["needs-triage"]),
      ok(),
      ok(),
    );

    await applyReject(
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

    await applyReject(
      runner,
      { repo: REPO, cwd: CWD },
      { ...REJECT, comment: undefined },
    );

    expect(run.mock.calls[1]?.[1].slice(0, 2)).toEqual(["issue", "comment"]);
  });
});

describe("applyReject takes ready-for-agent off a direct dependent before the close", () => {
  it("a ready dependent loses ready-for-agent in the same edit that adds needs-triage, before the close", async () => {
    const { run, runner } = runnerWith(
      viewOf([], ["ready-for-agent"]),
      ok(),
      ok(),
      ok(),
    );

    const result = await applyReject(
      runner,
      { repo: REPO, cwd: CWD },
      { ...REJECT, comment: undefined },
    );

    expect(run.mock.calls).toEqual([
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
          "--remove-label",
          "ready-for-agent",
        ],
        { cwd: CWD },
      ],
      [
        "gh",
        ["issue", "close", "2300", "--repo", REPO, "--reason", "not planned"],
        { cwd: CWD },
      ],
    ]);
    expect(result).toEqual({ ok: true, commentUrl: undefined });
  });
});

describe("applyReject removes ready-for-agent from a dependent that already has needs-triage", () => {
  it("a dependent labelled needs-triage that still has ready-for-agent loses only ready-for-agent", async () => {
    const { run, runner } = runnerWith(
      viewOf([NOTICE], ["needs-triage", "ready-for-agent"]),
      ok(),
      ok(),
    );

    await applyReject(
      runner,
      { repo: REPO, cwd: CWD },
      { ...REJECT, comment: undefined },
    );

    expect(run.mock.calls).toEqual([
      ["gh", VIEW_ARGS, { cwd: CWD }],
      [
        "gh",
        [
          "issue",
          "edit",
          "2301",
          "--repo",
          REPO,
          "--remove-label",
          "ready-for-agent",
        ],
        { cwd: CWD },
      ],
      [
        "gh",
        ["issue", "close", "2300", "--repo", REPO, "--reason", "not planned"],
        { cwd: CWD },
      ],
    ]);
  });
});
