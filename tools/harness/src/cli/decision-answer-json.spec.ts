import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyAnswer } from "../decision/index.js";
import { readGraphIssues } from "../plan/index.js";
import { decideOne, repoName } from "./decision-answer-decide.js";
import {
  REPO,
  URL,
  close,
  harness,
  issue,
  run,
  setUpDecisions,
} from "./decision-answer-support.js";

// The --json form of `decision answer`: one object, with each answer's outcome, its comment and what
// it unblocks, and the count of decisions that had nothing to act on.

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

beforeEach(() => {
  setUpDecisions();
  vi.mocked(repoName).mockResolvedValue({ value: REPO });
  vi.mocked(decideOne).mockResolvedValue({
    value: { outcome: "none", reason: "no owner reply" },
  });
});

/** The report an approve close makes under --json: it closes as completed and triages nothing. */
const APPROVED_REPORT = {
  issue: 12,
  outcome: "closed",
  closedAs: "completed",
  comment: "sender: the main session (decision answer)\nAnswered: approve.",
  commentUrl: URL,
  dependents: [13],
  ready: [14],
  triaged: [],
  remove: [],
  triageAdd: [],
  triageRemove: [],
};

describe("decision answer --json", () => {
  it("prints one object: whether it was a dry run, each answer's outcome with its comment and what it unblocks, and how many decisions had nothing to act on", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([
      issue(12),
      issue(15),
      issue(16),
    ]);
    vi.mocked(decideOne).mockImplementation(
      async (_context, _repo, _graph, decision) => {
        if (decision.number === 12) {
          return { value: close(12) };
        }
        if (decision.number === 15) {
          return {
            value: {
              outcome: "not-handled",
              issue: 15,
              message:
                "Not handled yet: the owner's question reply on #15 closes nothing.",
            },
          };
        }
        return { value: { outcome: "none", reason: "no owner reply" } };
      },
    );
    const { ctx, out } = harness({}, true);

    expect(await run()?.run(ctx)).toBe(0);

    expect(JSON.parse(out())).toEqual({
      dryRun: false,
      answers: [
        APPROVED_REPORT,
        {
          issue: 15,
          outcome: "not-handled",
          message:
            "Not handled yet: the owner's question reply on #15 closes nothing.",
        },
      ],
      skipped: 1,
    });
    expect(applyAnswer).toHaveBeenCalledTimes(1);
  });

  it("marks a dry run as would-close with no comment URL, and posts nothing", async () => {
    vi.mocked(decideOne).mockResolvedValue({ value: close(12) });
    const { ctx, out } = harness({ "dry-run": true }, true);

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(JSON.parse(out())).toEqual({
      dryRun: true,
      answers: [
        {
          issue: 12,
          outcome: "would-close",
          closedAs: "completed",
          comment:
            "sender: the main session (decision answer)\nAnswered: approve.",
          dependents: [13],
          ready: [14],
          triaged: [],
          remove: [],
          triageAdd: [],
          triageRemove: [],
        },
      ],
      skipped: 0,
    });
  });
});
