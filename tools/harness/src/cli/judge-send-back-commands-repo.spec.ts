import { describe, expect, it, vi } from "vitest";
import { hasSentBack, readPr } from "../judge/index.js";
import { ROOT } from "./judge-command-support.js";
import {
  refusalOf,
  sendBackOf,
  UNDERCURRENT,
} from "./judge-send-back-commands-support.js";
import { sendBackCommand } from "./judge-send-back-commands.js";
import { prNumber } from "./judge-shared.js";
import { trailFor } from "./judge-verdict.js";
import { readTextOption } from "./text-option.js";

vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(async () => "junners"),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  hasSentBack: vi.fn(),
  approvedAfter: vi.fn(() => false),
  readPr: vi.fn(),
  trustOf: vi.fn(() => Promise.resolve(undefined)),
  sentBackAt: vi.fn(() => undefined),
  sendBackBody: vi.fn(),
}));
vi.mock("./judge-verdict.js", () => ({
  trailFor: vi.fn(async () => ({ approvals: [], sendBacks: [] })),
  carryLines: vi.fn(() => ""),
  carryJson: vi.fn(() => ({})),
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

describe("judge send-back --repo: the rerun a failed read names", () => {
  it("names --repo in the rerun it passes to the verdict read, when the send-back is already on the head", async () => {
    const { context } = sendBackOf({
      options: {
        reason: "too slow",
        category: "failed-check",
        repo: UNDERCURRENT,
      },
      app: true,
    });
    vi.mocked(hasSentBack).mockReturnValue(true);

    await sendBackCommand.run(context);
    expect(trailFor).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        rerun: "harness judge send-back 42 --repo corekraft/undercurrent",
      }),
    );
  });
});

describe("judge send-back --repo", () => {
  it("posts one comment on the named repository and records no send-back event in app mode", async () => {
    const { context, run, stdout, write } = sendBackOf({
      options: {
        reason: "too slow",
        category: "failed-check",
        repo: UNDERCURRENT,
      },
      app: true,
    });
    vi.mocked(hasSentBack).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(0);
    expect(readPr).toHaveBeenCalledWith(
      context,
      ROOT,
      UNDERCURRENT,
      42,
      "harness judge send-back 42 --repo corekraft/undercurrent",
    );
    expect(run.mock.calls).toEqual([
      [
        "gh",
        ["pr", "comment", "42", "--repo", UNDERCURRENT, "--body", "SIGNED"],
        { cwd: ROOT },
      ],
    ]);
    expect(write).not.toHaveBeenCalled();
    expect(stdout).toHaveBeenCalledWith(
      "PR #42 of corekraft/undercurrent: sent back; the reason is on that PR and no send-back event is recorded\n",
    );
  });

  it("names the named repository in the rerun hint when its comment fails", async () => {
    const { context, run } = sendBackOf({
      options: {
        reason: "too slow",
        category: "failed-check",
        repo: UNDERCURRENT,
      },
      app: true,
    });
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "boom" });
    vi.mocked(hasSentBack).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(1);
    expect(refusalOf()).toContain(
      "rerun `harness judge send-back 42 --repo corekraft/undercurrent`",
    );
  });
});

describe("judge send-back --repo hints", () => {
  it("names the named repository in the reason's rerun hint and in the PR usage", async () => {
    const { context } = sendBackOf({
      options: {
        reason: "too slow",
        category: "failed-check",
        repo: UNDERCURRENT,
      },
      app: true,
    });

    await sendBackCommand.run(context);
    expect(readTextOption).toHaveBeenCalledWith(
      expect.objectContaining({
        rerun: "`harness judge send-back 42 --repo corekraft/undercurrent`",
      }),
      expect.anything(),
      expect.anything(),
    );
    expect(prNumber).toHaveBeenCalledWith(
      "42",
      expect.stringContaining("--repo corekraft/undercurrent"),
    );
  });

  it("names the named repository in the category hint", async () => {
    const { context } = sendBackOf({
      options: { reason: "x", repo: UNDERCURRENT },
    });

    expect(await sendBackCommand.run(context)).toBe(1);
    expect(refusalOf()).toContain("--repo corekraft/undercurrent");
  });

  it("names the named repository in the empty-reason hint", async () => {
    const { context } = sendBackOf({
      options: { category: "failed-check", repo: UNDERCURRENT },
      app: true,
    });
    vi.mocked(readTextOption).mockResolvedValue({ text: "  " });

    expect(await sendBackCommand.run(context)).toBe(1);
    expect(refusalOf()).toContain(
      "A send-back needs a reason. Run `harness judge send-back",
    );
    expect(refusalOf()).toContain("--repo corekraft/undercurrent");
  });

  it("declares the --repo flag and lists it in its help", () => {
    expect(sendBackCommand.options).toHaveProperty("repo", "string");
    expect(sendBackCommand.help.flags).toHaveProperty("repo");
  });
});
