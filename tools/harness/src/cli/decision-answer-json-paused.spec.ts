import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyAnswer, type AnswerAction } from "../decision/index.js";
import { readGraphIssues } from "../plan/index.js";
import { decideOne, repoName } from "./decision-answer-decide.js";
import {
  REPO,
  URL,
  close,
  harness,
  issue,
  reject,
  run,
  setUpDecisions,
} from "./decision-answer-support.js";

// The --json form of the labels `decision answer` changes (#2258): a close that lifts a paused decision's
// pause names decision:paused as removed, a reject names its triage labels too, and a label action names
// every label it adds and removes. Each path is read real and dry, so a machine reader sees every change.

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./decision-answer-decide.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./decision-answer-decide.js")>()),
  decideOne: vi.fn(),
  repoName: vi.fn(),
}));
vi.mock("./decision-answer-lines.js", () => ({
  lineOf: vi.fn(),
}));

const COMMENT =
  "sender: the main session (decision answer)\nAnswered: approve.";
const QUESTION_MESSAGE =
  "#12 gets decision:paused: its default waits until the owner's next reply that is not a question.";

beforeEach(() => {
  setUpDecisions();
  vi.mocked(repoName).mockResolvedValue({ value: REPO });
  vi.mocked(readGraphIssues).mockResolvedValue([issue(12)]);
  vi.mocked(decideOne).mockResolvedValue({
    value: { outcome: "none", reason: "no owner reply" },
  });
});

/** The one answer --json printed, decided by the action given, with the dry-run flag set when asked. */
async function answerJson(action: AnswerAction, dryRun = false) {
  vi.mocked(decideOne).mockResolvedValue({ value: action });
  const { ctx, out } = harness(dryRun ? { "dry-run": true } : {}, true);
  expect(await run()?.run(ctx)).toBe(0);
  return JSON.parse(out()).answers[0];
}

describe("decision answer --json names the labels a close changes", () => {
  it("an approve that lifts a paused decision's pause names decision:paused as removed, and no triage label", async () => {
    expect(await answerJson(close(12, { resume: true }))).toEqual({
      issue: 12,
      outcome: "closed",
      closedAs: "completed",
      comment: COMMENT,
      commentUrl: URL,
      dependents: [13],
      ready: [14],
      triaged: [],
      remove: ["decision:paused"],
      triageAdd: [],
      triageRemove: [],
    });
    expect(applyAnswer).toHaveBeenCalledTimes(1);
  });

  it("a dry run of an approve that lifts a paused decision's pause names decision:paused as would-removed, and posts nothing", async () => {
    expect(await answerJson(close(12, { resume: true }), true)).toEqual({
      issue: 12,
      outcome: "would-close",
      closedAs: "completed",
      comment: COMMENT,
      dependents: [13],
      ready: [14],
      triaged: [],
      remove: ["decision:paused"],
      triageAdd: [],
      triageRemove: [],
    });
    expect(applyAnswer).not.toHaveBeenCalled();
  });

  it("a reject that lifts a paused decision's pause names decision:paused as removed, and its triage labels", async () => {
    expect(await answerJson({ ...reject(12), resume: true })).toMatchObject({
      outcome: "closed",
      closedAs: "not planned",
      triaged: [13],
      remove: ["decision:paused"],
      triageAdd: ["needs-triage"],
      triageRemove: ["ready-for-agent"],
    });
  });

  it("a dry run of a reject names its triage labels as the ones it would change, with the comment it would post", async () => {
    expect(await answerJson(reject(12), true)).toMatchObject({
      outcome: "would-close",
      closedAs: "not planned",
      comment: reject(12).comment,
      triaged: [13],
      remove: [],
      triageAdd: ["needs-triage"],
      triageRemove: ["ready-for-agent"],
    });
  });
});

describe("decision answer --json names the labels a label action adds and removes", () => {
  it("a question's real run names decision:paused as the label it adds, and posts no comment", async () => {
    vi.mocked(applyAnswer).mockResolvedValue({
      ok: true,
      commentUrl: undefined,
    });
    expect(
      await answerJson({
        outcome: "labels",
        issue: 12,
        comment: undefined,
        add: ["decision:paused"],
        remove: [],
        message: QUESTION_MESSAGE,
      }),
    ).toEqual({
      issue: 12,
      outcome: "labelled",
      message: QUESTION_MESSAGE,
      add: ["decision:paused"],
      remove: [],
      commentUrl: null,
    });
  });

  it("a hold on a paused decision names decision:one-way-wait added and decision:paused removed", async () => {
    expect(
      await answerJson({
        outcome: "labels",
        issue: 12,
        comment: `${COMMENT}\nHeld.`,
        add: ["decision:one-way-wait"],
        remove: ["decision:paused"],
        message: "#12 gets decision:one-way-wait. Its pause is lifted.",
      }),
    ).toMatchObject({
      outcome: "labelled",
      add: ["decision:one-way-wait"],
      remove: ["decision:paused"],
    });
  });

  it("a free-text reply that lifts a paused decision's pause names decision:paused as removed, real and dry", async () => {
    const lift: AnswerAction = {
      outcome: "labels",
      issue: 12,
      comment: undefined,
      add: [],
      remove: ["decision:paused"],
      message:
        "Not handled yet: the owner's free-text reply on #12 closes nothing.",
    };

    expect(await answerJson(lift)).toMatchObject({
      outcome: "labelled",
      add: [],
      remove: ["decision:paused"],
    });
    expect(await answerJson({ ...lift, note: "a note" }, true)).toMatchObject({
      outcome: "would-label",
      add: [],
      remove: ["decision:paused"],
      note: "a note",
    });
  });
});
