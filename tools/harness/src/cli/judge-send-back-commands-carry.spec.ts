import { beforeEach, describe, expect, it, vi } from "vitest";
import { hasSentBack } from "../judge/index.js";
import { ROOT } from "./judge-command-support.js";
import { sendBackOf } from "./judge-send-back-commands-support.js";
import { sendBackCommand } from "./judge-send-back-commands.js";
import { carryJson, carryLines, trailFor } from "./judge-verdict.js";
import { readTextOption } from "./text-option.js";

vi.mock("../judge/index.js", () => ({
  JudgeError: class extends Error {},
  hasSentBack: vi.fn(),
  requireJudge: vi.fn(),
  approvedAfter: vi.fn(() => false),
  ignoredSendBackLine: vi.fn(() => undefined),
  trustOf: vi.fn(() => Promise.resolve(undefined)),
  readPr: vi.fn(),
  recordSendBackEvent: vi.fn(),
  sendBackBody: vi.fn(() => "BODY"),
  sendBackLabel: vi.fn(() => "label"),
  sentBackAt: vi.fn(),
}));
vi.mock("../sender/index.js", () => ({
  signedBody: vi.fn(() => ({ body: "SIGNED" })),
}));
vi.mock("./judge-shared.js", () => ({
  failed: vi.fn(),
  openJudgeLedger: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));
vi.mock("./judge-target.js", () => ({ appModeOf: vi.fn() }));
vi.mock("./text-option.js", () => ({ readTextOption: vi.fn() }));
vi.mock("./judge-verdict.js", () => ({
  trailFor: vi.fn(),
  carryLines: vi.fn(),
  carryJson: vi.fn(),
}));

const CARRY = {
  from: "0123456789abcdef0123456789abcdef01234567",
  to: "abcdef1234",
  outcome: "carried" as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(trailFor).mockResolvedValue({ approvals: [], sendBacks: [] });
  vi.mocked(carryLines).mockReturnValue("");
  vi.mocked(carryJson).mockReturnValue({});
  vi.mocked(readTextOption).mockResolvedValue({ text: "too slow" });
});

describe("judge send-back prints the carries of the verdict it reads", () => {
  it("reads the verdict trail for the PR and its rerun command, on a first send-back too", async () => {
    const { context } = sendBackOf();
    vi.mocked(hasSentBack).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(trailFor).toHaveBeenCalledWith(context, {
      root: ROOT,
      repo: "corekraft/kore",
      pr: 42,
      rerun: "harness judge send-back 42",
    });
  });

  it("prints the carry lines after the send-back line", async () => {
    const { context, stdout } = sendBackOf();
    vi.mocked(hasSentBack).mockReturnValue(false);
    vi.mocked(trailFor).mockResolvedValue({
      approvals: [],
      sendBacks: [],
      carries: [CARRY],
    });
    vi.mocked(carryLines).mockReturnValue("CARRY LINES\n");

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(carryLines).toHaveBeenCalledWith([CARRY]);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: sent back with the reason on the queue\nCARRY LINES\n",
    );
  });

  it("prints the send-back as JSON under --json, with the carries", async () => {
    const { context, stdout } = sendBackOf({ json: true });
    vi.mocked(hasSentBack).mockReturnValue(false);
    vi.mocked(trailFor).mockResolvedValue({
      approvals: [],
      sendBacks: [],
      carries: [CARRY],
    });
    vi.mocked(carryJson).mockReturnValue({ carries: [CARRY] });

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(carryJson).toHaveBeenCalledWith([CARRY]);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({
        pr: 42,
        sentBack: true,
        recorded: true,
        carries: [CARRY],
      })}\n`,
    );
  });

  it("says in JSON that no send-back event is recorded for another repository", async () => {
    const { context, stdout } = sendBackOf({
      json: true,
      app: true,
      options: {
        reason: "too slow",
        category: "failed-check",
        repo: "corekraft/undercurrent",
      },
    });
    vi.mocked(hasSentBack).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ pr: 42, sentBack: true, recorded: false })}\n`,
    );
  });
});
