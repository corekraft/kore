import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { principlesCheck } from "./checks-review.js";
import { HEAD, OTHER_HEAD, REVIEWERS, review, view } from "./checks-support.js";
import { verdictHeads } from "./verdict-carry.js";

vi.mock("../sender/index.js", () => ({
  withoutSender: vi.fn((body: string) => body),
}));
vi.mock("./verdict-carry.js", () => ({ verdictHeads: vi.fn() }));

const RUNNER = {} as Runner;
const CARRY = { base: "main", carryOn: true };
const EARLIER = OTHER_HEAD.slice(0, 8);
const COMMITS = [OTHER_HEAD, HEAD];

function gather(
  comments: ReturnType<typeof review>[],
  carry?: { base: string; carryOn: boolean; warn?: (line: string) => void },
  commitShas = COMMITS,
) {
  return principlesCheck(
    { runner: RUNNER, root: "/repo", repo: "corekraft/kore" },
    view({ commitShas, comments }),
    REVIEWERS,
    carry,
    undefined,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("principlesCheck carries a verdict named on an earlier PR commit", () => {
  it("blocks on a later finding on the carried head, with git told the head and the earlier commit", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OTHER_HEAD]);
    const comments = [
      review(
        `principles-review: 2 violations head ${EARLIER}`,
        "reviewer-bot",
        "2026-11-14T12:00:00Z",
      ),
    ];
    expect(await gather(comments, CARRY)).toEqual({
      result: "fail",
      detail: "2 violations",
    });
    expect(verdictHeads).toHaveBeenCalledWith(RUNNER, {
      root: "/repo",
      repo: "corekraft/kore",
      base: "main",
      head: HEAD,
      earlierHeads: [OTHER_HEAD],
      carryOn: true,
      fetchFirst: true,
    });
  });

  it("fetches main and the head first, and hands the carry's warning to git, so a failed fetch is named", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD]);
    const warn = vi.fn();
    const comments = [
      review(
        `principles-review: 2 violations head ${EARLIER}`,
        "reviewer-bot",
        "2026-11-14T12:00:00Z",
      ),
    ];
    await gather(comments, { ...CARRY, warn });
    expect(verdictHeads).toHaveBeenCalledWith(
      RUNNER,
      expect.objectContaining({ fetchFirst: true, warn }),
    );
  });

  it("passes a clean verdict named on a head that git carries forward", async () => {
    vi.mocked(verdictHeads).mockResolvedValue([HEAD, OTHER_HEAD]);
    const comments = [
      review(
        `principles-review: No violations. head ${EARLIER}`,
        "reviewer-bot",
        "2026-11-14T09:00:00Z",
      ),
    ];
    expect(await gather(comments, CARRY)).toEqual({ result: "pass" });
  });
});

describe("principlesCheck judges the head alone when it has no reason to carry", () => {
  it("judges the head alone, and asks git for nothing, while the carry is off", async () => {
    const comments = [
      review(
        `principles-review: No violations. head ${EARLIER}`,
        "reviewer-bot",
        "2026-11-14T09:00:00Z",
      ),
    ];
    const check = await gather(comments, { base: "main", carryOn: false });
    expect(check.result).toBe("unverified");
    expect(verdictHeads).not.toHaveBeenCalled();
  });

  it("asks git for nothing when no verdict names an earlier commit", async () => {
    const comments = [
      review("principles-review: No violations.", "reviewer-bot"),
    ];
    expect(await gather(comments, CARRY)).toEqual({ result: "pass" });
    expect(verdictHeads).not.toHaveBeenCalled();
  });

  it("does not carry a name that matches no commit of the PR", async () => {
    const comments = [
      review(
        "principles-review: 1 violation head 1111111",
        "reviewer-bot",
        "2026-11-14T12:00:00Z",
      ),
    ];
    const check = await gather(comments, CARRY, [HEAD]);
    expect(check.result).toBe("unverified");
    expect(verdictHeads).not.toHaveBeenCalled();
  });

  it("judges the head alone when no carry is given", async () => {
    const comments = [
      review("principles-review: No violations.", "reviewer-bot"),
    ];
    expect(await gather(comments)).toEqual({ result: "pass" });
    expect(verdictHeads).not.toHaveBeenCalled();
  });
});
