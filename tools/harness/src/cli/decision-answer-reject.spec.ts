import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyAnswer } from "../decision/index.js";
import { decideOne, repoName } from "./decision-answer-decide.js";
import { lineOf } from "./decision-answer-lines.js";
import {
  REPO,
  URL,
  close,
  harness,
  reject,
  run,
  setUpDecisions,
} from "./decision-answer-support.js";

// `decision answer` on a reject (#2257): the decision closes as not planned, its comment names the
// affected dependents, and the direct ones are reported as sent to triage. The decision, the close
// and the line each report is printed by are mocked: the text of a line is decision-answer-lines.spec.ts's.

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

beforeEach(() => {
  setUpDecisions();
  vi.mocked(repoName).mockResolvedValue({ value: REPO });
  vi.mocked(decideOne).mockResolvedValue({
    value: { outcome: "none", reason: "no owner reply" },
  });
  vi.mocked(lineOf).mockReturnValue(LINE);
});

describe("decision answer on a reject", () => {
  it("closes a rejected decision through applyAnswer, and reports it closed as not planned with its direct dependent sent to triage", async () => {
    const rejected = reject(12);
    vi.mocked(decideOne).mockResolvedValue({ value: rejected });
    vi.mocked(applyAnswer).mockResolvedValue({ ok: true, commentUrl: URL });
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).toHaveBeenCalledWith(
      expect.anything(),
      { repo: "corekraft/kore", cwd: "/repo" },
      rejected,
    );
    expect(lineOf).toHaveBeenCalledWith({
      issue: 12,
      outcome: "closed",
      closedAs: "not planned",
      comment: rejected.comment,
      commentUrl: URL,
      dependents: [13, 14],
      ready: [],
      triaged: [13],
      remove: [],
      triageAdd: ["needs-triage"],
      triageRemove: ["ready-for-agent"],
    });
    expect(out()).toBe(`${LINE}\n`);
  });

  it("a reject whose answer is already on the issue closes with no new decision comment", async () => {
    vi.mocked(decideOne).mockResolvedValue({
      value: reject(12, { comment: undefined }),
    });
    vi.mocked(applyAnswer).mockResolvedValue({
      ok: true,
      commentUrl: undefined,
    });
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(lineOf).toHaveBeenCalledWith({
      issue: 12,
      outcome: "closed",
      closedAs: "not planned",
      comment: null,
      commentUrl: null,
      dependents: [13, 14],
      ready: [],
      triaged: [13],
      remove: [],
      triageAdd: ["needs-triage"],
      triageRemove: ["ready-for-agent"],
    });
    expect(out()).toBe(`${LINE}\n`);
  });
});

describe("decision answer reports a reject in each output form", () => {
  it("reports the rejected close in --json as not planned, with the affected dependents and those sent to triage", async () => {
    vi.mocked(decideOne).mockResolvedValue({ value: reject(12) });
    vi.mocked(applyAnswer).mockResolvedValue({ ok: true, commentUrl: URL });
    const { ctx, out } = harness({}, true);

    expect(await run()?.run(ctx)).toBe(0);

    expect(JSON.parse(out())).toEqual({
      dryRun: false,
      answers: [
        {
          issue: 12,
          outcome: "closed",
          closedAs: "not planned",
          comment:
            "sender: the main session (decision answer)\nRejected: the decision closes as not planned.\nAffected, not unblocked: 2 open issues transitively: #13, #14.\nSent to triage: #13.",
          commentUrl: URL,
          dependents: [13, 14],
          ready: [],
          triaged: [13],
          remove: [],
          triageAdd: ["needs-triage"],
          triageRemove: ["ready-for-agent"],
        },
      ],
      skipped: 0,
    });
  });

  it("a dry run of a reject reports it would close as not planned, and posts and closes nothing", async () => {
    const rejected = reject(12);
    vi.mocked(decideOne).mockResolvedValue({ value: rejected });
    const { ctx, runner, out } = harness({ "dry-run": true });

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(runner.run).not.toHaveBeenCalled();
    expect(lineOf).toHaveBeenCalledWith({
      issue: 12,
      outcome: "would-close",
      closedAs: "not planned",
      comment: rejected.comment,
      dependents: [13, 14],
      ready: [],
      triaged: [13],
      remove: [],
      triageAdd: ["needs-triage"],
      triageRemove: ["ready-for-agent"],
    });
    expect(out()).toBe(`${LINE}\n`);
  });
});

describe("decision answer on an approve", () => {
  it("an approve still closes as completed, with no triage, so the approve close is reported as completed", async () => {
    const approved = close(12);
    vi.mocked(decideOne).mockResolvedValue({ value: approved });
    vi.mocked(applyAnswer).mockResolvedValue({ ok: true, commentUrl: URL });
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(lineOf).toHaveBeenCalledWith({
      issue: 12,
      outcome: "closed",
      closedAs: "completed",
      comment: approved.comment,
      commentUrl: URL,
      dependents: [13],
      ready: [14],
      triaged: [],
      remove: [],
      triageAdd: [],
      triageRemove: [],
    });
    expect(out()).toBe(`${LINE}\n`);
  });
});
