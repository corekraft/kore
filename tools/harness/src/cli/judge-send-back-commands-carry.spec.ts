import { describe, expect, it, vi } from "vitest";
import { hasSentBack, trailOf } from "../judge/index.js";
import { sendBackOf } from "./judge-send-back-commands-support.js";
import { sendBackCommand } from "./judge-send-back-commands.js";
import { readTextOption } from "./text-option.js";

vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(async () => "junners"),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  hasSentBack: vi.fn(),
  approvedAfter: vi.fn(() => false),
  readPr: vi.fn(),
  sentBackAt: vi.fn(() => undefined),
  trailOf: vi.fn(async () => ({ approvals: [], sendBacks: [] })),
  sendBackBody: vi.fn(),
}));
vi.mock("../sender/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../sender/index.js")>()),
  signedBody: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  failed: vi.fn(),
  openJudgeLedger: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));
vi.mock("./judge-target.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-target.js")>()),
  appModeOf: vi.fn(),
}));
vi.mock("./text-option.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./text-option.js")>()),
  readTextOption: vi.fn(),
}));

const EARLIER = "0123456789abcdef0123456789abcdef01234567";
const CARRY = { from: EARLIER, to: "abcdef1234", outcome: "carried" as const };

describe("judge send-back names each verdict it carries", () => {
  it("prints each carry on its own line, after the send-back line", async () => {
    const { context, stdout } = sendBackOf();
    vi.mocked(hasSentBack).mockReturnValue(false);
    vi.mocked(trailOf).mockResolvedValue({
      approvals: [],
      sendBacks: [],
      carries: [CARRY],
    });

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      "PR #42: sent back with the reason on the queue\ncarry: head 0123456 carried to head abcdef1\n",
    );
  });

  it("reads the verdict trail on a first send-back too, so its carries can be named", async () => {
    const { context } = sendBackOf();
    vi.mocked(hasSentBack).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(trailOf).toHaveBeenCalledTimes(1);
  });

  it("prints the send-back as JSON under --json, with its carries", async () => {
    const { context, stdout } = sendBackOf({ json: true });
    vi.mocked(hasSentBack).mockReturnValue(false);
    vi.mocked(trailOf).mockResolvedValue({
      approvals: [],
      sendBacks: [],
      carries: [CARRY],
    });

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({
        pr: 42,
        sentBack: true,
        recorded: true,
        carries: [CARRY],
      })}\n`,
    );
  });

  it("prints the send-back as JSON under --json with no carries key when none carried", async () => {
    const { context, stdout } = sendBackOf({ json: true });
    vi.mocked(hasSentBack).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ pr: 42, sentBack: true, recorded: true })}\n`,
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
    vi.mocked(readTextOption).mockResolvedValue({ text: "too slow" });

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ pr: 42, sentBack: true, recorded: false })}\n`,
    );
  });
});
