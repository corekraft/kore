import { beforeEach, describe, expect, it, vi } from "vitest";
import { approvalFor, type Carry } from "../judge/index.js";
import { contextOf, REPO, ROOT } from "./judge-command-support.js";
import { repoOf } from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";
import { carryLines, trailFor } from "./judge-verdict.js";
import { repoHint, targetOf, verdictOf } from "./judge-merge-verdict.js";

vi.mock("../judge/index.js", () => ({ approvalFor: vi.fn() }));
vi.mock("./judge-verdict.js", () => ({
  trailFor: vi.fn(),
  carryLines: vi.fn(() => ""),
  carryJson: vi.fn(() => ({})),
}));
vi.mock("./judge-shared.js", () => ({ repoOf: vi.fn() }));
vi.mock("./judge-target.js", () => ({ appModeOf: vi.fn() }));

const APPROVAL = {
  kind: "judge",
  login: "kore-judge",
  commit: "abc1234",
  at: "2026-01-02T03:00:00Z",
} as const;
const CARRY: Carry = {
  from: "0123456789",
  to: "abc1234",
  outcome: "carried",
};

beforeEach(() => {
  vi.mocked(trailFor).mockResolvedValue({ approvals: [], sendBacks: [] });
  vi.mocked(approvalFor).mockReturnValue(APPROVAL);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(appModeOf).mockResolvedValue(false);
});

describe("repoHint names the repository only for an app", () => {
  it("adds --repo for an app repository", () => {
    expect(repoHint(true, "corekraft/undercurrent")).toBe(
      " --repo corekraft/undercurrent",
    );
  });

  it("adds nothing for the kore origin", () => {
    expect(repoHint(false, REPO)).toBe("");
  });
});

describe("targetOf reads the repository and whether the command runs in app mode", () => {
  it("returns the repository and the app mode the command was given", async () => {
    const { context } = contextOf("42");
    vi.mocked(repoOf).mockResolvedValue("corekraft/undercurrent");
    vi.mocked(appModeOf).mockResolvedValue(true);

    expect(await targetOf(context)).toEqual({
      repo: "corekraft/undercurrent",
      app: true,
    });
  });
});

describe("verdictOf returns the approval the trail gives for the head", () => {
  it("returns the approval for the head, with the carries of the trail", async () => {
    const { context } = contextOf("42");
    vi.mocked(trailFor).mockResolvedValue({
      approvals: [],
      sendBacks: [],
      carries: [CARRY],
    });

    const verdict = await verdictOf(
      { context, root: ROOT, repo: REPO, pr: 42, app: false },
      "abc1234",
    );
    expect(verdict).toEqual({ approval: APPROVAL, carries: [CARRY] });
    expect(approvalFor).toHaveBeenCalledWith(expect.anything(), "abc1234", 42, {
      merge: "harness judge merge 42",
    });
  });

  it("prints the carries, then rethrows, when no approval fits the head", async () => {
    const { context, stdout } = contextOf("42");
    vi.mocked(trailFor).mockResolvedValue({
      approvals: [],
      sendBacks: [],
      carries: [CARRY],
    });
    vi.mocked(carryLines).mockReturnValue("carried from def5678\n");
    vi.mocked(approvalFor).mockImplementation(() => {
      throw new Error("no judge approval on abc1234");
    });

    await expect(
      verdictOf(
        { context, root: ROOT, repo: REPO, pr: 42, app: false },
        "abc1234",
      ),
    ).rejects.toThrow("no judge approval on abc1234");
    expect(stdout).toHaveBeenCalledWith("carried from def5678\n");
  });

  it("prints no carry lines when the refused head has no carries", async () => {
    const { context, stdout } = contextOf("42");
    vi.mocked(approvalFor).mockImplementation(() => {
      throw new Error("no judge approval on abc1234");
    });

    await expect(
      verdictOf(
        { context, root: ROOT, repo: REPO, pr: 42, app: false },
        "abc1234",
      ),
    ).rejects.toThrow("no judge approval on abc1234");
    expect(stdout).not.toHaveBeenCalled();
  });
});

describe("verdictOf names the --repo rerun in app mode", () => {
  it("asks the trail and the approval gate for the rerun that names the repository", async () => {
    const { context } = contextOf("42");
    const repo = "corekraft/undercurrent";
    const rerun = `harness judge merge 42 --repo ${repo}`;

    await verdictOf(
      { context, root: ROOT, repo, pr: 42, app: true },
      "abc1234",
    );

    expect(trailFor).toHaveBeenCalledWith(context, {
      root: ROOT,
      repo,
      pr: 42,
      rerun,
    });
    expect(approvalFor).toHaveBeenCalledWith(expect.anything(), "abc1234", 42, {
      merge: rerun,
    });
  });
});
