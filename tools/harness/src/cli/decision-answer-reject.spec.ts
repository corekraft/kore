import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyAnswer, decideAnswer } from "../decision/index.js";
import {
  URL,
  close,
  harness,
  reject,
  run,
  setUpDecisions,
} from "./decision-answer-support.js";

// `decision answer` on a reject (#2257): the decision closes as not planned, its comment names the
// affected dependents, and the direct ones are reported as sent to triage. The decision and the close
// are mocked, as in decision-answer-commands.spec.ts.

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));

beforeEach(() => {
  setUpDecisions();
});

describe("decision answer on a reject", () => {
  it("closes a rejected decision through applyAnswer, and prints that it closed as not planned and sent its direct dependent to triage", async () => {
    const rejected = reject(12);
    vi.mocked(decideAnswer).mockReturnValue(rejected);
    vi.mocked(applyAnswer).mockResolvedValue({ ok: true, commentUrl: URL });
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).toHaveBeenCalledWith(
      expect.anything(),
      { repo: "corekraft/kore", cwd: "/repo" },
      rejected,
    );
    expect(out()).toBe(
      `Closed #12 as not planned: ${URL}\nSent to triage: #13.\n`,
    );
  });

  it("reports the rejected close in --json as not planned, with the affected dependents and those sent to triage", async () => {
    vi.mocked(decideAnswer).mockReturnValue(reject(12));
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
        },
      ],
      skipped: 0,
    });
  });

  it("a dry run of a reject says it would close as not planned, and posts and closes nothing", async () => {
    vi.mocked(decideAnswer).mockReturnValue(reject(12));
    const { ctx, runner, out } = harness({ "dry-run": true });

    expect(await run()?.run(ctx)).toBe(0);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(runner.run).not.toHaveBeenCalled();
    expect(out()).toBe(
      "Would close #12 as not planned, posting:\nsender: the main session (decision answer)\nRejected: the decision closes as not planned.\nAffected, not unblocked: 2 open issues transitively: #13, #14.\nSent to triage: #13.\n",
    );
  });

  it("a reject whose answer is already on the issue closes with no new decision comment", async () => {
    vi.mocked(decideAnswer).mockReturnValue(reject(12, { comment: undefined }));
    vi.mocked(applyAnswer).mockResolvedValue({
      ok: true,
      commentUrl: undefined,
    });
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(out()).toBe(
      "Closed #12 as not planned: already answered, so nothing new was posted.\nSent to triage: #13.\n",
    );
  });

  it("an approve still closes as completed, so the approve close output is unchanged", async () => {
    vi.mocked(decideAnswer).mockReturnValue(close(12));
    vi.mocked(applyAnswer).mockResolvedValue({ ok: true, commentUrl: URL });
    const { ctx, out } = harness();

    expect(await run()?.run(ctx)).toBe(0);

    expect(out()).toBe(`Closed #12: ${URL}\n`);
  });
});
