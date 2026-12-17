import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { ghReviewIo, type ReviewIo } from "./review-gh.js";
import { sessionReviewPorts } from "./review-run-io.js";

vi.mock("../judge/index.js", () => {
  class ErrorStandIn extends Error {}
  return { JudgeError: ErrorStandIn };
});
vi.mock("./review-gh.js", () => ({
  ghReviewIo: vi.fn<(context: CommandContext) => Promise<ReviewIo>>(),
}));
vi.mock("./judge-shared.js", () => ({
  openJudgeLedger: vi.fn(),
}));
vi.mock("../session/index.js", () => ({
  terminalsFor: vi.fn(() => ({})),
  SessionRegistry: { open: vi.fn(() => Promise.resolve({})) },
}));

let io: {
  view: ReturnType<typeof vi.fn>;
  identity: ReturnType<typeof vi.fn>;
  comment: ReturnType<typeof vi.fn>;
};
let context: CommandContext;

beforeEach(() => {
  vi.resetAllMocks();
  io = { view: vi.fn(), identity: vi.fn(), comment: vi.fn() };
  vi.mocked(ghReviewIo).mockResolvedValue(io as unknown as ReviewIo);
  context = {
    deps: { root: () => Promise.resolve("/repo") },
  } as unknown as CommandContext;
});

describe("the review run comments as the Reviewer identity its ports name", () => {
  it("names the Reviewer for the already-posted check and comments with its environment", async () => {
    io.identity.mockResolvedValue({
      reviewers: ["app/kore-reviewer"],
      env: { GH_TOKEN: "REVIEWER-TOKEN" },
    });
    io.comment.mockResolvedValue("URL");
    const ports = await sessionReviewPorts(context);
    expect(await ports.reviewers()).toEqual(["app/kore-reviewer"]);
    expect(await ports.comment(42, "B")).toBe("URL");
    expect(io.comment).toHaveBeenCalledWith(42, "B", {
      GH_TOKEN: "REVIEWER-TOKEN",
    });
  });

  it("names no Reviewer and comments as the ambient login when role tokens are off", async () => {
    io.identity.mockResolvedValue({});
    io.comment.mockResolvedValue("URL");
    const ports = await sessionReviewPorts(context);
    expect(await ports.reviewers()).toBeUndefined();
    expect(await ports.comment(42, "B")).toBe("URL");
    expect(io.comment).toHaveBeenCalledWith(42, "B", undefined);
  });

  it("comments with a token made after the review ended, not the one made at the start", async () => {
    io.identity
      .mockResolvedValueOnce({
        reviewers: ["app/kore-reviewer"],
        env: { GH_TOKEN: "TOKEN-AT-START" },
      })
      .mockResolvedValueOnce({
        reviewers: ["app/kore-reviewer"],
        env: { GH_TOKEN: "TOKEN-AFTER-REVIEW" },
      });
    io.comment.mockResolvedValue("URL");
    const ports = await sessionReviewPorts(context);
    await ports.reviewers();
    await ports.comment(42, "B");
    expect(io.comment).toHaveBeenCalledWith(42, "B", {
      GH_TOKEN: "TOKEN-AFTER-REVIEW",
    });
  });
});
