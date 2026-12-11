import { beforeEach, describe, expect, it, vi } from "vitest";
import { judgeRange } from "./accept-rule.js";
import { readAppliedCommit } from "./applied-commit.js";
import { MAIN_REF, syncBareClone } from "./bare-clone.js";
import { readCommitFacts } from "./history.js";
import { judgeHost, type HostJudgeInput } from "./shadow-judge.js";
import { HostUpdateReadError } from "./read-error.js";
import { rangeFields } from "./shadow-verdict.js";
import type { Runner } from "../runtime/index.js";

vi.mock("./accept-rule.js", () => ({ judgeRange: vi.fn() }));
vi.mock("./applied-commit.js", () => ({ readAppliedCommit: vi.fn() }));
vi.mock("./bare-clone.js", () => ({
  MAIN_REF: "refs/heads/main",
  syncBareClone: vi.fn(),
}));
vi.mock("./history.js", () => ({ readCommitFacts: vi.fn() }));
vi.mock("./shadow-verdict.js", () => ({ rangeFields: vi.fn() }));

const APPLIED = "a".repeat(40);
const HEAD = "b".repeat(40);
const JUDGE = "judge-app";
const COMMIT = { sha: HEAD };
const RANGE = {
  accepted: true,
  head: HEAD,
  reasons: [],
  commits: [],
  held: [],
};
const FIELDS: ReturnType<typeof rangeFields> = {
  verdict: "accept",
  reasons: [],
  held: [],
  heldCount: 0,
  apply: [HEAD],
};
const SOURCE = { get: vi.fn(), repo: "corekraft/kore" };

function judgeInput(overrides: Partial<HostJudgeInput> = {}): HostJudgeInput {
  return {
    runner: {} as Runner,
    source: SOURCE,
    judge: JUDGE,
    paths: { applied: "/state/applied", clone: "/state/clone" },
    ...overrides,
  };
}

function arrangeHealthyHost(): void {
  vi.resetAllMocks();
  vi.mocked(readAppliedCommit).mockResolvedValue(APPLIED);
  vi.mocked(syncBareClone).mockResolvedValue(HEAD);
  vi.mocked(readCommitFacts).mockResolvedValue([COMMIT] as never);
  vi.mocked(judgeRange).mockReturnValue(RANGE);
  vi.mocked(rangeFields).mockReturnValue(FIELDS);
}

describe("the host judgment when the applied commit is missing", () => {
  beforeEach(arrangeHealthyHost);

  it("holds the range and leaves the clone untouched when no applied commit is recorded", async () => {
    vi.mocked(readAppliedCommit).mockResolvedValue(undefined);

    const judged = await judgeHost(judgeInput());

    expect(judged).toMatchObject({
      verdict: "hold",
      reasons: ["no applied commit is recorded on the host"],
      applied: null,
      head: null,
    });
    expect(syncBareClone).not.toHaveBeenCalled();
    expect(readCommitFacts).not.toHaveBeenCalled();
  });
});

describe("the host judgment when the range is read", () => {
  beforeEach(arrangeHealthyHost);

  it("reads the commits of main since the applied commit and judges them as the judge app", async () => {
    const input = judgeInput();

    await judgeHost(input);

    expect(syncBareClone).toHaveBeenCalledWith(input.runner, "/state/clone");
    expect(readCommitFacts).toHaveBeenCalledWith(
      input.runner,
      "/state/clone",
      { main: MAIN_REF, since: APPLIED },
      SOURCE,
    );
    expect(judgeRange).toHaveBeenCalledWith({
      applied: APPLIED,
      commits: [COMMIT],
      judge: JUDGE,
    });
  });

  it("gives the applied commit and the head of main", async () => {
    const judged = await judgeHost(judgeInput());

    expect(judged).toMatchObject({ applied: APPLIED, head: HEAD });
  });

  it.each(["current", "accept", "hold"] as const)(
    "gives the %s verdict that the range fields give",
    async (verdict) => {
      vi.mocked(rangeFields).mockReturnValue({ ...FIELDS, verdict });

      const judged = await judgeHost(judgeInput());

      expect(rangeFields).toHaveBeenCalledWith(RANGE);
      expect(judged).toMatchObject({ verdict });
    },
  );

  it("gives the fields that rangeFields returns", async () => {
    const held = [{ sha: "d".repeat(40), reasons: ["a commit is held"] }];
    vi.mocked(rangeFields).mockReturnValue({
      verdict: "hold",
      reasons: ["a reason"],
      held,
      heldCount: 1,
      apply: [],
    });

    const judged = await judgeHost(judgeInput());

    expect(judged).toMatchObject({
      verdict: "hold",
      reasons: ["a reason"],
      held,
      heldCount: 1,
      apply: [],
    });
  });
});

describe("the host judgment when a read fails", () => {
  beforeEach(arrangeHealthyHost);

  it("gives an error with its message and keeps the applied commit and head when an applied commit is not in the history of main", async () => {
    const message = "the applied commit is not in the history of main";
    vi.mocked(readCommitFacts).mockRejectedValue(
      new HostUpdateReadError(message),
    );

    const judged = await judgeHost(judgeInput());

    expect(judged).toMatchObject({
      verdict: "error",
      reasons: [message],
      applied: APPLIED,
      head: HEAD,
    });
    expect(judgeRange).not.toHaveBeenCalled();
  });

  it("gives an error and a null head when the clone cannot be synced", async () => {
    vi.mocked(syncBareClone).mockRejectedValue(
      new HostUpdateReadError("the clone of main failed"),
    );

    const judged = await judgeHost(judgeInput());

    expect(judged).toMatchObject({
      verdict: "error",
      reasons: ["the clone of main failed"],
      applied: APPLIED,
      head: null,
    });
    expect(readCommitFacts).not.toHaveBeenCalled();
  });

  it("gives an error and a null applied commit when the applied commit file cannot be read", async () => {
    vi.mocked(readAppliedCommit).mockRejectedValue(
      new HostUpdateReadError("the applied commit file is unreadable"),
    );

    const judged = await judgeHost(judgeInput());

    expect(judged).toMatchObject({
      verdict: "error",
      reasons: ["the applied commit file is unreadable"],
      applied: null,
      head: null,
    });
    expect(syncBareClone).not.toHaveBeenCalled();
  });

  it("throws an error that is not a read error", async () => {
    const failure = new Error("the git process crashed");
    vi.mocked(readCommitFacts).mockRejectedValue(failure);

    await expect(judgeHost(judgeInput())).rejects.toBe(failure);
  });
});
