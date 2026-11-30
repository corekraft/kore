import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyAnswer, type AnswerAction } from "../decision/index.js";
import { decideOne, repoName } from "./decision-answer-decide.js";
import { lineOf } from "./decision-answer-lines.js";
import {
  REPO,
  URL,
  harness,
  run,
  setUpDecisions,
} from "./decision-answer-support.js";

// `decision answer` on a hold or a question (#2258): each labels the decision and closes nothing. The decision,
// the labelling and the line each report is printed by are mocked: the text of a line is decision-answer-lines.spec.ts's.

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

const LINE = "the line lineOf prints for the report";
const HELD =
  "#12 gets decision:one-way-wait: it is a one-way wait and will not take its default, and it waits for the owner's reply.";
const HOLD_COMMENT =
  "sender: the main session (decision answer)\nHeld: the decision is a one-way wait, so it will not take its default.";
const HOLD: AnswerAction = {
  outcome: "labels",
  issue: 12,
  comment: HOLD_COMMENT,
  add: ["decision:one-way-wait"],
  remove: [],
  message: HELD,
};

beforeEach(() => {
  setUpDecisions();
  vi.mocked(repoName).mockResolvedValue({ value: REPO });
  vi.mocked(decideOne).mockResolvedValue({
    value: { outcome: "none", reason: "no owner reply" },
  });
  vi.mocked(lineOf).mockReturnValue(LINE);
});

describe("decision answer on a hold", () => {
  it("labels a held decision through applyAnswer, and reports it labelled with the comment it posted", async () => {
    vi.mocked(decideOne).mockResolvedValue({ value: HOLD });
    vi.mocked(applyAnswer).mockResolvedValue({ ok: true, commentUrl: URL });
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).toHaveBeenCalledWith(
      expect.anything(),
      { repo: "corekraft/kore", cwd: "/repo" },
      HOLD,
    );
    expect(lineOf).toHaveBeenCalledWith({
      issue: 12,
      outcome: "labelled",
      message: HELD,
      add: ["decision:one-way-wait"],
      remove: [],
      commentUrl: URL,
    });
    expect(out()).toBe(`${LINE}\n`);
  });

  it("a dry run reports the hold as would-label with the comment it would post, and writes nothing", async () => {
    vi.mocked(decideOne).mockResolvedValue({ value: HOLD });
    const { ctx } = harness({ "dry-run": true });

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(lineOf).toHaveBeenCalledWith({
      issue: 12,
      outcome: "would-label",
      add: ["decision:one-way-wait"],
      remove: [],
      comment: HOLD_COMMENT,
      note: null,
    });
  });

  it("a label that fails exits 1 and prints the message the gh step named", async () => {
    vi.mocked(decideOne).mockResolvedValue({ value: HOLD });
    vi.mocked(applyAnswer).mockResolvedValue({
      ok: false,
      error: "gh issue edit failed for #12: nope.",
    });
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);

    expect(err()).toBe("gh issue edit failed for #12: nope.\n");
  });
});
