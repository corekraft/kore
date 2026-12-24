import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { checkedPrecheck, failed, prNumber } from "./judge-shared.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { mergeRelease, refuseMerged } from "./judge-merge-release.js";
import { targetOf, verdictOf } from "./judge-merge-verdict.js";
import { contextOf, REPO, reportOf, ROOT } from "./judge-command-support.js";

vi.mock("./judge-merge-tickets.js", () => ({
  planTickets: vi.fn(),
  closeTickets: vi.fn(),
}));
vi.mock("../judge/index.js", () => ({
  mainRedGate: vi.fn(),
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
  summary: vi.fn(),
  requireJudge: vi.fn(),
  approvalText: vi.fn(),
}));
vi.mock("./judge-merge-verdict.js", () => ({
  targetOf: vi.fn(),
  verdictOf: vi.fn(),
  repoHint: vi.fn(() => ""),
  carryLines: vi.fn(() => ""),
  carryJson: vi.fn(() => ({})),
  squashBodyOf: async () =>
    "Adds the change.\n\nSafety-pattern: feature-flagged",
}));
vi.mock("../flow/index.js", () => ({ DEFAULT_COST: {} }));
vi.mock("../runtime/index.js", () => ({ REPOSITORY_OPTIONS: {} }));
vi.mock("./judge-owner.js", () => ({ ownerLoginFor: vi.fn() }));
vi.mock("./judge-send-back-commands.js", () => ({ sendBackCommand: {} }));
vi.mock("./judge-merge-release.js", () => ({
  mergeRelease: vi.fn(),
  refuseMerged: vi.fn(),
}));
vi.mock("./judge-shared.js", () => ({
  FAILED: 1,
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  repoOf: vi.fn(),
  reviewersOf: vi.fn(),
}));

describe("harness judge merge: which function takes a release pull request", () => {
  beforeEach(() => {
    vi.mocked(prNumber).mockReturnValue(42);
    vi.mocked(targetOf).mockResolvedValue({ repo: REPO, app: false });
    vi.mocked(verdictOf).mockResolvedValue({
      approval: {
        kind: "judge",
        login: "kore-judge",
        commit: "abc1234",
        at: "2026-01-02T03:00:00Z",
      },
      carries: [],
    });
    vi.mocked(failed).mockReturnValue(1);
  });

  const merge = async (result: "pass" | "fail") => {
    vi.mocked(checkedPrecheck).mockResolvedValue(
      reportOf({ ok: result === "pass", releaseProof: { result } }),
    );
    const { context, run, stderr } = contextOf("42");
    const code = await mergeCommands.merge?.run(context);
    const target = { context, root: ROOT, repo: REPO, pr: 42 };
    return { code, run, stderr, target };
  };

  it("asks whether it is merged, then hands the proven head to the release steps", async () => {
    const { code, run, target } = await merge("pass");

    expect(code).toBe(0);
    expect(refuseMerged).toHaveBeenCalledWith(target);
    expect(mergeRelease).toHaveBeenCalledWith({ ...target, head: "abc1234" });
    expect(run).not.toHaveBeenCalled();
  });

  it("asks only whether it is merged when the precheck refuses it", async () => {
    const { code, run, target } = await merge("fail");

    expect(code).toBe(1);
    expect(refuseMerged).toHaveBeenCalledWith(target);
    expect(mergeRelease).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("reports the merged refusal in place of the precheck's", async () => {
    const merged = new JudgeError("PR #42 is already merged");
    vi.mocked(refuseMerged).mockRejectedValue(merged);

    const { code, stderr, target } = await merge("fail");
    expect(code).toBe(1);
    expect(failed).toHaveBeenCalledWith(target.context, merged);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("calls neither for a pull request with no release proof", async () => {
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf());
    await mergeCommands.merge?.run(contextOf("42").context);
    expect(refuseMerged).not.toHaveBeenCalled();
    expect(mergeRelease).not.toHaveBeenCalled();
  });
});
