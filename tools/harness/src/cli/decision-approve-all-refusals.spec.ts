import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyAnswer,
  bodyAt,
  decideAnswer,
  listedDecisionsOf,
  targetsOf,
} from "../decision/index.js";
import { lineOf } from "./decision-answer-lines.js";
import { approvesOf } from "./decision-approve-all-approves.js";
import { readOpenGraph } from "./decision-approve-all-reads.js";
import {
  AT,
  BODY_AT,
  decision,
  harness,
  run,
  setUpApproveAll,
} from "./decision-approve-all-support.js";

const OLDER = "2026-11-28T04:00:00Z";

describe("decision approve-all refuses when the owner login cannot be read", () => {
  it("exits 1 with the config's message, reading and approving nothing", async () => {
    vi.mocked(approvesOf).mockResolvedValue({
      error: "the harness config is not valid JSON",
    });
    const { ctx, err } = harness();

    expect(await run()?.run(ctx)).toBe(1);

    expect(err()).toMatch(/the harness config is not valid JSON/);
    expect(readOpenGraph).not.toHaveBeenCalled();
    expect(applyAnswer).not.toHaveBeenCalled();
  });
});

vi.mock("../decision/index.js");
vi.mock("./decision-approve-all-approves.js");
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
    vi.mocked(approvesOf).mockResolvedValue({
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

  it("reports a refused decision on stderr, leaves it open, still approves the others, and exits 0 so a rerun finishes", async () => {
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

    expect(code).toBe(0);
    expect(err()).toMatch(/the line lineOf prints/);
    expect(applyAnswer).toHaveBeenCalledTimes(1);
    expect(applyAnswer).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ issue: 2261 }),
    );
  });
});

describe("decision approve-all's refusal does not fail a rerun", () => {
  it("exits 0 again on a rerun that finds the same refusal, so the rerun succeeds and posts nothing twice", async () => {
    vi.mocked(decideAnswer).mockReturnValue({
      outcome: "refused",
      reason: "option X is not one of its options",
    });
    const first = harness();
    const second = harness();

    const firstCode = await run()?.run(first.ctx);
    const secondCode = await run()?.run(second.ctx);

    expect([firstCode, secondCode]).toEqual([0, 0]);
    expect(applyAnswer).not.toHaveBeenCalled();
  });
});

describe("decision approve-all skips an approve all it cannot read, and approves the rest", () => {
  it("skips an older approve all it cannot read, reports it with the next step, and still approves what the newer one listed", async () => {
    vi.mocked(approvesOf).mockResolvedValue({
      value: {
        owner: "corekraft-owner",
        approves: [{ at: OLDER }, { at: AT }],
      },
    });
    vi.mocked(bodyAt).mockImplementation((_edits, at) =>
      at === OLDER ? undefined : BODY_AT,
    );
    const { ctx, out } = harness({}, true);

    const code = await run()?.run(ctx);

    expect(code).toBe(0);
    expect(applyAnswer).toHaveBeenCalledTimes(1);
    const printed = JSON.parse(out()) as {
      approvals: {
        at: string;
        unresolved: string | null;
        answers: unknown[];
      }[];
    };
    expect(printed.approvals[0]).toMatchObject({ at: OLDER });
    expect(printed.approvals[0]?.unresolved).toMatch(
      /post a fresh approve all/,
    );
    expect(printed.approvals[1]?.unresolved).toBeNull();
    expect(printed.approvals[1]?.answers).toHaveLength(1);
  });

  it("exits 1 for the newest approve all when its body cannot be read, after approving the older one it could read", async () => {
    vi.mocked(approvesOf).mockResolvedValue({
      value: {
        owner: "corekraft-owner",
        approves: [{ at: OLDER }, { at: AT }],
      },
    });
    vi.mocked(bodyAt).mockImplementation((_edits, at) =>
      at === AT ? undefined : BODY_AT,
    );
    const { ctx, err } = harness();

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(applyAnswer).toHaveBeenCalledTimes(1);
    expect(err()).toMatch(new RegExp(AT));
    expect(err()).toMatch(/post a fresh approve all/);
  });
});

describe("decision approve-all prints what it did", () => {
  it("under --json, prints the unreadable approve all in the object, with the next step, and writes no error line", async () => {
    vi.mocked(bodyAt).mockReturnValue(undefined);
    const { ctx, out, err } = harness({}, true);

    const code = await run()?.run(ctx);

    expect(code).toBe(1);
    expect(err()).toBe("");
    const printed = JSON.parse(out()) as {
      approvals: { unresolved: string }[];
    };
    expect(printed.approvals[0]?.unresolved).toMatch(
      /post a fresh approve all/,
    );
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
