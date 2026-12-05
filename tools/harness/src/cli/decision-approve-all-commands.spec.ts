import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyAnswer,
  approvedInputOf,
  approveAllsOf,
  bodyAt,
  decideAnswer,
  listedDecisionsOf,
  repliedSince,
  targetsOf,
} from "../decision/index.js";
import { lineOf } from "./decision-answer-lines.js";
import {
  readComments,
  readEdits,
  readOpenGraph,
  readOwnerItems,
  readRepo,
} from "./decision-approve-all-reads.js";
import {
  AT,
  BODY_AT,
  BRIEF,
  CLOSE,
  EDITS,
  OWNER,
  REPO,
  ROOT,
  harness,
  run,
  setUpApproveAll,
} from "./decision-approve-all-support.js";

vi.mock("../decision/index.js");
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));
vi.mock("./decision-approve-all-reads.js");
vi.mock("./decision-answer-lines.js", () => ({ lineOf: vi.fn() }));

const OLDER = "2026-11-28T04:00:00Z";

beforeEach(() => {
  setUpApproveAll();
});

describe("decision approve-all's usage summary names what it approves and what it leaves alone", () => {
  it("names the untagged approve all on #1923, the body's edit history, and that a later decision is not touched", () => {
    const summary = run()?.summary ?? "";

    expect(summary).toMatch(/untagged approve all on #1923/);
    expect(summary).toMatch(/edit history/);
    expect(summary).toMatch(/not touched/);
  });

  it("has a help record that names its purpose", () => {
    expect(run()?.help.purpose.trim()).not.toBe("");
  });
});

describe("decision approve-all reads what it needs and nothing more", () => {
  it("reads the repository, the owner-items issue and its edit history, and the open decisions", async () => {
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(readRepo).toHaveBeenCalledWith(ctx);
    expect(readOwnerItems).toHaveBeenCalledWith(ctx, REPO);
    expect(readEdits).toHaveBeenCalledWith(ctx, REPO);
    expect(readOpenGraph).toHaveBeenCalledWith(ctx, REPO);
  });

  it("reads no edit history and no decision when the owner-items issue holds no untagged approve all", async () => {
    vi.mocked(approveAllsOf).mockReturnValue([]);
    const { ctx, out } = harness();

    const code = await run()?.run(ctx);

    expect(code).toBe(0);
    expect(readEdits).not.toHaveBeenCalled();
    expect(readComments).not.toHaveBeenCalled();
    expect(applyAnswer).not.toHaveBeenCalled();
    expect(out()).toBe("No untagged approve all on #1923 to act on.\n");
  });
});

describe("decision approve-all resolves each approve all to the inbox as it stood then", () => {
  it("reads the owner-items body as it stood at the approve all's time, and the decisions its inbox block listed then", async () => {
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(bodyAt).toHaveBeenCalledWith(EDITS, AT);
    expect(listedDecisionsOf).toHaveBeenCalledWith(BODY_AT);
  });

  it("approves only the decisions the inbox listed at that time, so a decision added after it is never read or closed", async () => {
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(targetsOf).toHaveBeenCalledWith([2254], new Set([2254, 2300]));
    expect(decideAnswer).toHaveBeenCalledTimes(1);
    expect(decideAnswer).not.toHaveBeenCalledWith(
      expect.objectContaining({ issue: 2300 }),
    );
    expect(readComments).not.toHaveBeenCalledWith(ctx, REPO, 2300);
  });

  it("skips a listed decision that is no longer open, and reads none of its comments", async () => {
    vi.mocked(listedDecisionsOf).mockReturnValue([2254, 2270]);
    vi.mocked(targetsOf).mockReturnValue({ targets: [2254], skipped: [2270] });
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(readComments).not.toHaveBeenCalledWith(ctx, REPO, 2270);
    expect(decideAnswer).not.toHaveBeenCalledWith(
      expect.objectContaining({ issue: 2270 }),
    );
  });

  it("applies each approve all as an approve reply at its time, so the decision's own answer rules decide the close", async () => {
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(approvedInputOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 2254, state: "open", brief: BRIEF }),
      AT,
    );
  });
});

describe("decision approve-all closes each decision once per run", () => {
  function twoApproveAlls(): void {
    vi.mocked(approveAllsOf).mockReturnValue([{ at: OLDER }, { at: AT }]);
    vi.mocked(targetsOf).mockImplementation((listed, open) => ({
      targets: listed.filter((issue) => open.has(issue)),
      skipped: listed.filter((issue) => !open.has(issue)),
    }));
  }

  it("removes a decision the first approve all closed from the open set, so the second neither reads nor closes it again", async () => {
    twoApproveAlls();
    const { ctx } = harness();

    const code = await run()?.run(ctx);

    expect(code).toBe(0);
    expect(targetsOf).toHaveBeenLastCalledWith([2254], new Set([2300]));
    expect(applyAnswer).toHaveBeenCalledTimes(1);
    expect(decideAnswer).toHaveBeenCalledTimes(1);
  });

  it("under --dry-run, reports the decision the second approve all would skip as no longer open, not as a second close", async () => {
    twoApproveAlls();
    const { ctx, out } = harness({ "dry-run": true }, true);

    await run()?.run(ctx);

    const printed = JSON.parse(out()) as {
      approvals: { closed: number[]; answers: unknown[] }[];
    };
    expect(printed.approvals[0]?.answers).toHaveLength(1);
    expect(printed.approvals[1]).toMatchObject({ closed: [2254] });
    expect(printed.approvals[1]?.answers).toHaveLength(0);
    expect(decideAnswer).toHaveBeenCalledTimes(1);
    expect(applyAnswer).not.toHaveBeenCalled();
  });
});

describe("decision approve-all closes what it approves, and only that", () => {
  it("closes each approved decision through applyAnswer, in the repository and directory the command was given", async () => {
    const { ctx, runner } = harness();

    await run()?.run(ctx);

    expect(applyAnswer).toHaveBeenCalledWith(
      runner,
      { repo: REPO, cwd: ROOT },
      CLOSE,
    );
  });

  it("under --dry-run decides and prints, and closes nothing", async () => {
    const { ctx } = harness({ "dry-run": true });

    const code = await run()?.run(ctx);

    expect(code).toBe(0);
    expect(applyAnswer).not.toHaveBeenCalled();
    expect(lineOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 2254, outcome: "would-close" }),
    );
  });

  it("does not close a decision the owner replied to after the approve all, since that reply is the answer", async () => {
    vi.mocked(repliedSince).mockReturnValue(true);
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(decideAnswer).not.toHaveBeenCalled();
    expect(applyAnswer).not.toHaveBeenCalled();
    expect(lineOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 2254, outcome: "not-handled" }),
    );
  });

  it("does not close a decision whose answer is not an approve, and reports it refused", async () => {
    vi.mocked(decideAnswer).mockReturnValue({
      outcome: "reject",
      issue: 2254,
      comment: undefined,
      dependents: [],
      direct: [],
      notice: "notice",
    });
    const { ctx } = harness();

    const code = await run()?.run(ctx);

    expect(applyAnswer).not.toHaveBeenCalled();
    expect(code).toBe(0);
    expect(lineOf).toHaveBeenCalledWith(
      expect.objectContaining({ issue: 2254, outcome: "refused" }),
    );
  });

  it("reports a decision with nothing to act on as skipped, closing nothing", async () => {
    vi.mocked(decideAnswer).mockReturnValue({
      outcome: "none",
      reason: "no brief",
    });
    const { ctx } = harness();

    const code = await run()?.run(ctx);

    expect(code).toBe(0);
    expect(applyAnswer).not.toHaveBeenCalled();
  });
});

describe("decision approve-all counts only the owner login's approve alls and replies", () => {
  it("asks for the approve alls the owner login wrote, judged against that login", async () => {
    const comments = [{ body: "approve all", at: AT, login: OWNER }];
    vi.mocked(readOwnerItems).mockResolvedValue({
      value: { body: BODY_AT, comments },
    });
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(approveAllsOf).toHaveBeenCalledWith(comments, OWNER);
  });

  it("asks whether the owner login replied after the approve all, judged against that login", async () => {
    const comments = [{ body: "hold", at: AT, login: "another-account" }];
    vi.mocked(readComments).mockResolvedValue({ value: comments });
    const { ctx } = harness();

    await run()?.run(ctx);

    expect(repliedSince).toHaveBeenCalledWith(comments, 2254, AT, OWNER);
  });
});
