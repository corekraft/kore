import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { liftPause } from "./answer-hold-apply.js";
import { applyReject, type AnswerReject } from "./answer-reject.js";

// applyReject lifts a paused decision's pause through liftPause, which is the sibling module mocked here;
// the runner is the only other collaborator, and it is a fake.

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
vi.mock("../sender/index.js", () => ({
  readSender: vi.fn(),
  signedBody: vi.fn(),
}));

const DECISION = 2300;
const REPO = "corekraft/kore";
const CWD = "/work/issue-2300";
const URL = "https://github.com/corekraft/kore/issues/2300#issuecomment-1";
const DECISION_COMMENT =
  "sender: the main session (decision answer)\nRejected: the decision closes as not planned.\nAffected, not unblocked: none.\nSent to triage: none.";
const NOTICE = "sender: the main session (decision answer)\nRejected: x.";

function ok(stdout = "") {
  return { stdout, stderr: "", code: 0 };
}

/** A reject of a paused decision with no dependent: it posts its comment, lifts the pause, then closes. */
function pausedReject(): AnswerReject {
  return {
    outcome: "reject",
    issue: DECISION,
    comment: DECISION_COMMENT,
    dependents: [],
    direct: [],
    notice: NOTICE,
    resume: true,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("applyReject lifts a pause after the decision's comment and before the close", () => {
  it("a paused reject removes decision:paused after its comment and before it closes as not planned", async () => {
    const steps: string[] = [];
    const run = vi.fn<Runner["run"]>(async (_command, args) => {
      steps.push(args[1] ?? "");
      return ok(args[1] === "comment" ? `${URL}\n` : "");
    });
    vi.mocked(liftPause).mockImplementationOnce(async () => {
      steps.push("lift");
      return undefined;
    });

    const result = await applyReject(
      { run },
      { repo: REPO, cwd: CWD },
      pausedReject(),
    );

    expect(liftPause).toHaveBeenCalledWith(
      { run },
      { repo: REPO, cwd: CWD },
      DECISION,
    );
    expect(steps).toEqual(["comment", "lift", "close"]);
    expect(result).toEqual({ ok: true, commentUrl: URL });
  });

  it("a failed lift stops the close, and the error names the rerun", async () => {
    const run = vi.fn<Runner["run"]>(async () => ok(`${URL}\n`));
    vi.mocked(liftPause).mockResolvedValueOnce(
      "gh issue edit failed for #2300: nope.",
    );

    const result = await applyReject(
      { run },
      { repo: REPO, cwd: CWD },
      pausedReject(),
    );

    expect(run).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      ok: false,
      error: "gh issue edit failed for #2300: nope.",
    });
  });
});
