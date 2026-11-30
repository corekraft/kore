import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { ANSWER_COMMAND, type AnswerClose } from "./answer.js";
import type { AnswerSpawn } from "./answer-reading.js";
import type { ResearcherPort } from "./answer-researcher.js";
import { applyAnswer } from "./answer-apply.js";
import { applyReject, type AnswerReject } from "./answer-reject.js";
import type { AnswerLabels } from "./answer-hold.js";
import { applyLabels, liftPause } from "./answer-hold-apply.js";

vi.mock("./answer-reject.js", () => ({
  applyReject: vi.fn(),
  isRejectAnswer: vi.fn(),
  rejectOf: vi.fn(),
}));

vi.mock("./answer-hold-apply.js", () => ({
  applyLabels: vi.fn(),
  liftPause: vi.fn(),
}));

const DECISION = 2300;
const REPO = "corekraft/kore";
const CWD = "/work/issue-2300";
const URL = "https://github.com/corekraft/kore/issues/2300#issuecomment-1";
const COMMENT = `sender: the main session (${ANSWER_COMMAND})\nAnswered: approve, so the decision closes on its recommendation, A.\nUnblocks no open issue.\nDirectly ready: none.`;

const CLOSE: AnswerClose = {
  outcome: "close",
  issue: DECISION,
  comment: COMMENT,
  dependents: [],
  ready: [],
};

const REJECT: AnswerReject = {
  outcome: "reject",
  issue: DECISION,
  comment: undefined,
  dependents: [],
  direct: [],
  notice: "notice",
};

describe("applyAnswer hands a reject to applyReject", () => {
  it("performs a reject through applyReject with the same runner and target, and runs no gh call itself", async () => {
    const run = vi.fn<Runner["run"]>();
    const runner: Runner = { run };
    vi.mocked(applyReject).mockResolvedValueOnce({ ok: true, commentUrl: URL });

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, REJECT);

    expect(applyReject).toHaveBeenCalledWith(
      runner,
      { repo: REPO, cwd: CWD },
      REJECT,
    );
    expect(run).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, commentUrl: URL });
  });
});

describe("applyAnswer performs the action through the injected runner", () => {
  it("posts the sender-lined comment through gh, then closes the issue", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: `${URL}\n`, stderr: "", code: 0 });
    run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 0 });
    const runner: Runner = { run };

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, CLOSE);

    expect(run.mock.calls).toEqual([
      [
        "gh",
        ["issue", "comment", "2300", "--repo", REPO, "--body-file", "-"],
        { cwd: CWD, input: COMMENT },
      ],
      ["gh", ["issue", "close", "2300", "--repo", REPO], { cwd: CWD }],
    ]);
    expect(result).toEqual({ ok: true, commentUrl: URL });
  });

  it("a failed comment closes nothing and says so", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: "", stderr: "boom", code: 1 });
    const runner: Runner = { run };

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, CLOSE);

    expect(run).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      ok: false,
      error:
        "gh issue comment failed for #2300: boom. Check `gh auth status`, then rerun; nothing was closed.",
    });
  });

  it("a failed close after the comment names the rerun, which posts nothing new", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: `${URL}\n`, stderr: "", code: 0 });
    run.mockResolvedValueOnce({ stdout: "", stderr: "rate limited", code: 1 });
    const runner: Runner = { run };

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, CLOSE);

    expect(result).toEqual({
      ok: false,
      error:
        "The answer was posted on #2300, but gh issue close failed: rate limited. Rerun the answer: it closes the issue and posts nothing new.",
    });
  });

  it("an action with no new comment only closes the issue", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 0 });
    const runner: Runner = { run };

    const result = await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...CLOSE, comment: undefined },
    );

    expect(run.mock.calls).toEqual([
      ["gh", ["issue", "close", "2300", "--repo", REPO], { cwd: CWD }],
    ]);
    expect(result).toEqual({ ok: true, commentUrl: undefined });
  });
});

const LABELS: AnswerLabels = {
  outcome: "labels",
  issue: DECISION,
  comment: undefined,
  add: [],
  remove: ["decision:paused"],
  message: "the message",
};

describe("applyAnswer hands a label action to applyLabels, which runs no gh call of its own", () => {
  it("a labels action goes to applyLabels with the same runner and target, and its result is returned", async () => {
    const run = vi.fn<Runner["run"]>();
    const runner: Runner = { run };
    vi.mocked(applyLabels).mockResolvedValueOnce({
      ok: true,
      commentUrl: undefined,
    });

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, LABELS);

    expect(applyLabels).toHaveBeenCalledWith(
      runner,
      { repo: REPO, cwd: CWD },
      LABELS,
    );
    expect(run).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, commentUrl: undefined });
  });
});

describe("applyAnswer lifts a pause after the comment and before the close", () => {
  it("a close of a paused decision removes decision:paused after its comment and before it closes", async () => {
    const steps: string[] = [];
    const run = vi.fn<Runner["run"]>(async (_command, args) => {
      steps.push(args[1] ?? "");
      return args[1] === "comment"
        ? { stdout: `${URL}\n`, stderr: "", code: 0 }
        : { stdout: "", stderr: "", code: 0 };
    });
    const runner: Runner = { run };
    vi.mocked(liftPause).mockImplementationOnce(async () => {
      steps.push("lift");
      return undefined;
    });

    const result = await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...CLOSE, resume: true },
    );

    expect(liftPause).toHaveBeenCalledWith(
      runner,
      { repo: REPO, cwd: CWD },
      DECISION,
    );
    expect(steps).toEqual(["comment", "lift", "close"]);
    expect(result).toEqual({ ok: true, commentUrl: URL });
  });

  it("a failed lift stops the close, and the error names the rerun", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: `${URL}\n`, stderr: "", code: 0 });
    const runner: Runner = { run };
    vi.mocked(liftPause).mockResolvedValueOnce(
      "gh issue edit failed for #2300: nope.",
    );

    const result = await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...CLOSE, resume: true },
    );

    expect(run).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      ok: false,
      error: "gh issue edit failed for #2300: nope.",
    });
  });

  it("a close with no pause to lift never touches the labels", async () => {
    const run = vi.fn<Runner["run"]>();
    run.mockResolvedValueOnce({ stdout: `${URL}\n`, stderr: "", code: 0 });
    run.mockResolvedValueOnce({ stdout: "", stderr: "", code: 0 });
    const runner: Runner = { run };

    await applyAnswer(runner, { repo: REPO, cwd: CWD }, CLOSE);

    expect(liftPause).not.toHaveBeenCalled();
  });
});

const SPAWN: AnswerSpawn = {
  outcome: "spawn",
  issue: DECISION,
  name: "reading-2300-1764410405",
  brief: "Read back the owner's free-text reply on decision #2300.",
  reason: "a researcher reads the reply back; nothing closes until its reading",
};

describe("applyAnswer spawns one researcher for a free-text reply, through the injected port", () => {
  it("starts the researcher once through the port, with its name and brief, and runs no gh command", async () => {
    const run = vi.fn<Runner["run"]>();
    const runner: Runner = { run };
    const spawn = vi.fn<ResearcherPort["spawn"]>();
    spawn.mockResolvedValueOnce({ ok: true });

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, SPAWN, {
      spawn,
    });

    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn).toHaveBeenCalledWith({
      name: "reading-2300-1764410405",
      brief: "Read back the owner's free-text reply on decision #2300.",
    });
    expect(run).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, commentUrl: undefined });
  });

  it("a failed spawn closes nothing, names the cause and says the rerun spawns it again", async () => {
    const run = vi.fn<Runner["run"]>();
    const runner: Runner = { run };
    const spawn = vi.fn<ResearcherPort["spawn"]>();
    spawn.mockResolvedValueOnce({
      ok: false,
      error: "session spawn failed for reading-2300-1764410405: no hc terminal",
    });

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, SPAWN, {
      spawn,
    });

    expect(run).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: false,
      error:
        "session spawn failed for reading-2300-1764410405: no hc terminal. Nothing was posted on #2300; rerun the answer to spawn its researcher again.",
    });
  });
});

describe("applyAnswer's spawn lifts a paused decision's pause first, and refuses a spawn with no port", () => {
  it("on a paused decision, lifts the pause before it starts the researcher, so both happen in one run", async () => {
    const run = vi.fn<Runner["run"]>();
    const runner: Runner = { run };
    const spawn = vi.fn<ResearcherPort["spawn"]>();
    spawn.mockResolvedValueOnce({ ok: true });
    vi.mocked(liftPause).mockResolvedValueOnce(undefined);

    const result = await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...SPAWN, resume: true },
      { spawn },
    );

    expect(liftPause).toHaveBeenCalledWith(
      runner,
      { repo: REPO, cwd: CWD },
      DECISION,
    );
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true, commentUrl: undefined });
  });

  it("a pause that will not lift starts no researcher, and names the cause", async () => {
    const run = vi.fn<Runner["run"]>();
    const runner: Runner = { run };
    const spawn = vi.fn<ResearcherPort["spawn"]>();
    vi.mocked(liftPause).mockResolvedValueOnce(
      "gh issue edit failed for #2300: nope.",
    );

    const result = await applyAnswer(
      runner,
      { repo: REPO, cwd: CWD },
      { ...SPAWN, resume: true },
      { spawn },
    );

    expect(spawn).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: false,
      error: "gh issue edit failed for #2300: nope.",
    });
  });

  it("refuses a spawn when no researcher port is wired, and runs no gh command", async () => {
    const run = vi.fn<Runner["run"]>();
    const runner: Runner = { run };

    const result = await applyAnswer(runner, { repo: REPO, cwd: CWD }, SPAWN);

    expect(run).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: false,
      error:
        "No researcher port is wired, so no researcher was started for #2300. Wire the researcher port into decision answer, then rerun.",
    });
  });
});
