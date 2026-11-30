import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyAnswer,
  bodyAt,
  decideAnswer,
  listedDecisionsOf,
  targetsOf,
} from "../decision/index.js";
import { lineOf } from "./decision-answer-lines.js";
import { readOpenGraph, readOwnerItems } from "./decision-approve-all-reads.js";
import {
  AT,
  decision,
  harness,
  run,
  setUpApproveAll,
} from "./decision-approve-all-support.js";

// The command is the unit, as in decision-approve-all-commands.spec.ts: what it refuses and names, what it stops
// at, and what it prints. A refusal exits 1 and writes nothing the refused approve all would have written.

vi.mock("../decision/index.js");
vi.mock("./decision-approve-all-reads.js");
vi.mock("./decision-answer-lines.js", () => ({ lineOf: vi.fn() }));

beforeEach(() => {
  setUpApproveAll();
});

describe("decision approve-all refuses what it cannot read, and names the next step", () => {
  it("exits 1 and names the time when the body as it stood then is not in the edit history, approving nothing", async () => {
    vi.mocked(bodyAt).mockReturnValue(undefined);
    const { ctx, err } = harness();

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(err()).toMatch(new RegExp(AT));
    expect(err()).toMatch(/post a fresh approve all/);
    expect(applyAnswer).not.toHaveBeenCalled();
  });

  it("exits 1 and names the block when the owner-items issue had no decision-inbox block at that time", async () => {
    vi.mocked(listedDecisionsOf).mockReturnValue(undefined);
    const { ctx, err } = harness();

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(err()).toMatch(/decision-inbox block/);
    expect(applyAnswer).not.toHaveBeenCalled();
  });

  it("exits 1 with the gh message and the next step when the owner-items issue cannot be read", async () => {
    vi.mocked(readOwnerItems).mockResolvedValue({
      error:
        "gh issue view failed for #1923: boom. Check gh auth status, then rerun.",
    });
    const { ctx, err } = harness();

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(err()).toMatch(/boom/);
    expect(err()).toMatch(/gh auth status/);
  });

  it("stops at a close that fails and returns the message, so a rerun finishes without posting twice", async () => {
    vi.mocked(applyAnswer).mockResolvedValue({ ok: false, error: "boom" });
    const { ctx, err } = harness();

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(err()).toMatch(/boom/);
  });

  it("reports a refused decision on stderr and exits 1, and still approves the others it lists", async () => {
    vi.mocked(targetsOf).mockReturnValue({
      targets: [2254, 2261],
      skipped: [],
    });
    vi.mocked(listedDecisionsOf).mockReturnValue([2254, 2261]);
    vi.mocked(readOpenGraph).mockResolvedValue({
      value: [decision(2254), decision(2261)],
    });
    vi.mocked(decideAnswer)
      .mockReturnValueOnce({
        outcome: "refused",
        reason: "option X is not one of its options",
      })
      .mockReturnValueOnce({
        outcome: "close",
        issue: 2261,
        comment:
          "sender: the main session (decision answer)\nAnswered: approve.",
        dependents: [],
        ready: [],
      });
    const { ctx, err } = harness();

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(err()).toMatch(/the line lineOf prints/);
    expect(applyAnswer).toHaveBeenCalledTimes(1);
  });
});

describe("decision approve-all prints what it did", () => {
  it("under --json, prints the refusal as one error object first", async () => {
    vi.mocked(bodyAt).mockReturnValue(undefined);
    const { ctx, err } = harness({}, true);

    await run()?.run(ctx);

    expect(err().split("\n")[0]).toMatch(/^\{"error":/);
  });

  it("prints one line per decision it acted on, through the answer report's line", async () => {
    const { ctx, out } = harness();

    await run()?.run(ctx);

    expect(lineOf).toHaveBeenCalledTimes(1);
    expect(out()).toMatch(/the line lineOf prints/);
  });

  it("under --json, prints one object with dryRun, and each approve all's time, listed decisions, closed skips and answers", async () => {
    vi.mocked(listedDecisionsOf).mockReturnValue([2254, 2270]);
    vi.mocked(targetsOf).mockReturnValue({ targets: [2254], skipped: [2270] });
    const { ctx, out } = harness({}, true);

    await run()?.run(ctx);

    const printed = JSON.parse(out()) as {
      dryRun: boolean;
      approvals: {
        at: string;
        listed: number[];
        closed: number[];
        answers: unknown[];
      }[];
    };
    expect(printed.dryRun).toBe(false);
    expect(printed.approvals).toHaveLength(1);
    expect(printed.approvals[0]).toMatchObject({
      at: AT,
      listed: [2254, 2270],
      closed: [2270],
    });
    expect(printed.approvals[0]?.answers).toHaveLength(1);
  });
});
