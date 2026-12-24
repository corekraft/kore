import { describe, expect, it, vi } from "vitest";
import { hasSentBack, JudgeError, readPr, trustOf } from "../judge/index.js";
import { openJudgeLedger } from "./judge-shared.js";
import { readTextOption } from "./text-option.js";
import {
  CATEGORIES,
  refusalOf,
  sendBackOf,
  USAGE,
} from "./judge-send-back-commands-support.js";
import { sendBackCommand } from "./judge-send-back-commands.js";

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

describe("judge send-back refusals", () => {
  it("refuses a send-back with no category, names the list, and touches nothing", async () => {
    const { context, run } = sendBackOf({ options: { reason: "why" } });

    expect(await sendBackCommand.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(readPr).not.toHaveBeenCalled();
    expect(openJudgeLedger).not.toHaveBeenCalled();
    expect(refusalOf()).toBe(
      `A send-back needs a --category. Use one of: ${CATEGORIES}. ${USAGE}`,
    );
  });

  it("refuses a category that is not on the list, names the list, and touches nothing", async () => {
    const { context, run } = sendBackOf({
      options: { reason: "why", category: "misc" },
    });

    expect(await sendBackCommand.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(readPr).not.toHaveBeenCalled();
    expect(refusalOf()).toBe(
      `"misc" is not a send-back category. Use one of: ${CATEGORIES}. ${USAGE}`,
    );
  });

  it("refuses a send-back without a reason, and posts nothing", async () => {
    const { context, run } = sendBackOf({
      options: { reason: "   ", category: "other" },
    });
    vi.mocked(readTextOption).mockResolvedValue({ text: "   " });

    expect(await sendBackCommand.run(context)).toBe(1);
    expect(run).not.toHaveBeenCalled();
    expect(refusalOf()).toContain("A send-back needs a reason.");
  });

  it.each([
    "--reason and --reason-file together are refused. Pass the text with --reason <why> or the path with --reason-file <path>, not both.",
    "--reason-file reason.md does not exist. Write the reason to that path with the Write tool, then rerun `harness judge send-back 42`.",
    "--reason-file reason.md is empty. Write the reason into it with the Write tool, then rerun `harness judge send-back 42`.",
  ])(
    "refuses a reason that readTextOption reports as unusable, and touches nothing: %s",
    async (message) => {
      const { context, run, write } = sendBackOf({
        options: {
          reason: "too slow",
          "reason-file": "reason.md",
          category: "failed-check",
        },
      });
      vi.mocked(readTextOption).mockResolvedValue({ error: message });

      expect(await sendBackCommand.run(context)).toBe(1);
      expect(run).not.toHaveBeenCalled();
      expect(readPr).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
      expect(refusalOf()).toBe(message);
    },
  );

  it("hands readTextOption the rerun that names the PR, so a refused reason says how to rerun", async () => {
    const { context } = sendBackOf({
      options: { "reason-file": "reason.md", category: "failed-check" },
    });
    vi.mocked(readTextOption).mockResolvedValue({ error: "unused" });

    await sendBackCommand.run(context);
    expect(readTextOption).toHaveBeenCalledWith(
      expect.objectContaining({ rerun: "`harness judge send-back 42`" }),
      expect.anything(),
      expect.anything(),
    );
  });
});

describe("judge send-back refuses with the trust read's error, and posts nothing, when the trust read fails", () => {
  it("names the read's message and runs no gh command", async () => {
    const { context, run } = sendBackOf({
      options: { reason: "why", category: "other" },
    });
    vi.mocked(trustOf).mockRejectedValueOnce(
      new JudgeError("No ownerLogin is set in .claude/harness.json."),
    );
    vi.mocked(hasSentBack).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(1);
    expect(refusalOf()).toBe("No ownerLogin is set in .claude/harness.json.");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("judge send-back failures", () => {
  it("names the comment failure and the check to run before a rerun", async () => {
    const { context, run } = sendBackOf({
      options: { reason: "why", category: "other" },
    });
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "denied" });
    vi.mocked(hasSentBack).mockReturnValue(false);

    expect(await sendBackCommand.run(context)).toBe(1);
    expect(refusalOf()).toBe(
      "gh pr comment failed for PR #42: denied. Check `gh auth status` and the PR number, then rerun `harness judge send-back 42`.",
    );
  });

  it("rejects a send-back ledger event and says the comment is not posted twice", async () => {
    const { context } = sendBackOf({
      options: { reason: "why", category: "other" },
      record: { ok: false, field: "label", message: "full" },
    });
    vi.mocked(hasSentBack).mockReturnValue(true);

    expect(await sendBackCommand.run(context)).toBe(1);
    expect(refusalOf()).toContain(
      "its ledger event was rejected: full Fix the ledger, then rerun `harness judge send-back 42`; the comment is not posted twice.",
    );
  });
});
