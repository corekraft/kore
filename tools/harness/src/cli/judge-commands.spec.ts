import { describe, expect, it, vi } from "vitest";
import { summary } from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { judgeCommands } from "./judge-commands.js";
import { declarationCommands } from "./judge-declaration-command.js";
import { diffCommands } from "./judge-diff-command.js";
import { approveCommands } from "./judge-approve-command.js";
import { mergeCommands } from "./judge-merge-commands.js";
import {
  checkedPrecheck,
  failed,
  FAILED,
  prNumber,
  record,
  reviewersOf,
  targetOf,
} from "./judge-shared.js";
import { REPO, reportOf, ROOT } from "./judge-command-support.js";
import { requireFreshBundle } from "./judge-freshness.js";
import { recordDeclaration } from "./judge-declaration-command.js";

vi.mock("../judge/index.js");
vi.mock("./judge-freshness.js");
vi.mock("./judge-declaration-command.js", () => ({
  declarationCommands: { declaration: { summary: "declaration" } },
  recordDeclaration: vi.fn(),
}));
vi.mock("./judge-diff-command.js", () => ({
  diffCommands: { diff: { summary: "diff" } },
}));
vi.mock("./judge-approve-command.js", () => ({
  approveCommands: { approve: { summary: "approve" } },
}));
vi.mock("./judge-merge-commands.js", () => ({
  mergeCommands: { merge: { summary: "merge" }, "send-back": { summary: "" } },
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  checkedPrecheck: vi.fn(),
  failed: vi.fn(),
  prNumber: vi.fn(),
  record: vi.fn(),
  reviewersOf: vi.fn(),
  targetOf: vi.fn(),
}));

const REPORT = reportOf();
const UNDERCURRENT = "corekraft/undercurrent";

function contextOf(
  json = false,
  operand: string | undefined = "42",
  options: Record<string, string> = { reviewer: "bot" },
) {
  const stdout = vi.fn();
  const context = contextWith(
    { root: vi.fn().mockResolvedValue(ROOT), stdout },
    options,
    json,
    operand,
  );
  return { context, stdout };
}

function ready(target = { repo: REPO, mode: "platform", origin: REPO }) {
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(targetOf).mockResolvedValue(target as never);
  vi.mocked(reviewersOf).mockResolvedValue(["bot"]);
  vi.mocked(summary).mockReturnValue("SUMMARY");
}

describe("harness judge precheck", () => {
  it("runs the precheck on the PR, prints the summary, and records the verdict", async () => {
    const { context, stdout } = contextOf();
    ready();
    vi.mocked(checkedPrecheck).mockResolvedValue(REPORT);

    expect(await judgeCommands.precheck?.run(context)).toBe(0);
    expect(prNumber).toHaveBeenCalledWith(
      "42",
      expect.stringContaining("Run `harness judge precheck <pr>"),
    );
    expect(checkedPrecheck).toHaveBeenCalledWith(
      context,
      ROOT,
      REPO,
      42,
      ["bot"],
      false,
    );
    expect(stdout).toHaveBeenCalledWith("SUMMARY");
    expect(record).toHaveBeenCalledWith(context, REPORT, false);
    expect(recordDeclaration).toHaveBeenCalledWith(context, REPORT, false);
  });
});

describe("harness judge precheck with --repo", () => {
  it("checks the freshness of the bundle against the platform origin, not the named repository", async () => {
    const { context } = contextOf(false, "42", { repo: UNDERCURRENT });
    ready({ repo: UNDERCURRENT, mode: "app", origin: REPO });
    vi.mocked(checkedPrecheck).mockResolvedValue(REPORT);

    await judgeCommands.precheck?.run(context);
    expect(requireFreshBundle).toHaveBeenCalledWith(context, ROOT, REPO);
  });

  it("runs the checked precheck, its writes and the summary in app mode for a named repository", async () => {
    const { context, stdout } = contextOf(false, "42", { repo: UNDERCURRENT });
    ready({ repo: UNDERCURRENT, mode: "app", origin: REPO });
    vi.mocked(checkedPrecheck).mockResolvedValue(REPORT);

    expect(await judgeCommands.precheck?.run(context)).toBe(0);
    expect(checkedPrecheck).toHaveBeenCalledWith(
      context,
      ROOT,
      UNDERCURRENT,
      42,
      ["bot"],
      true,
    );
    expect(record).toHaveBeenCalledWith(context, REPORT, true);
    expect(recordDeclaration).toHaveBeenCalledWith(context, REPORT, true);
    expect(stdout).toHaveBeenCalledWith(`repository: ${UNDERCURRENT}\nSUMMARY`);
  });

  it("names the repository in the JSON report in app mode", async () => {
    const { context, stdout } = contextOf(true, "42", { repo: UNDERCURRENT });
    ready({ repo: UNDERCURRENT, mode: "app", origin: REPO });
    vi.mocked(checkedPrecheck).mockResolvedValue(REPORT);

    await judgeCommands.precheck?.run(context);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ ...REPORT, repo: UNDERCURRENT })}\n`,
    );
  });
});

describe("harness judge precheck verdict and failures", () => {
  it("checks the harness bundle is fresh before it reads the PR", async () => {
    const { context } = contextOf();
    ready();
    vi.mocked(checkedPrecheck).mockResolvedValue(REPORT);

    await judgeCommands.precheck?.run(context);
    expect(requireFreshBundle).toHaveBeenCalledWith(context, ROOT, REPO);
    expect(
      vi.mocked(requireFreshBundle).mock.invocationCallOrder[0],
    ).toBeLessThan(vi.mocked(checkedPrecheck).mock.invocationCallOrder[0] ?? 0);
  });

  it("stops without a precheck when the bundle is behind main", async () => {
    const { context } = contextOf();
    ready();
    const error = new Error("behind");
    vi.mocked(requireFreshBundle).mockRejectedValue(error);
    vi.mocked(failed).mockReturnValue(1);

    expect(await judgeCommands.precheck?.run(context)).toBe(1);
    expect(failed).toHaveBeenCalledWith(context, error);
    expect(checkedPrecheck).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it("prints the report as JSON under --json", async () => {
    const { context, stdout } = contextOf(true);
    ready();
    vi.mocked(checkedPrecheck).mockResolvedValue(REPORT);

    await judgeCommands.precheck?.run(context);
    expect(stdout).toHaveBeenCalledWith(`${JSON.stringify(REPORT)}\n`);
  });

  it("fails with the failing exit code when the precheck does not pass, still printing and recording it", async () => {
    const { context, stdout } = contextOf();
    ready();
    vi.mocked(checkedPrecheck).mockResolvedValue(reportOf({ ok: false }));

    expect(await judgeCommands.precheck?.run(context)).toBe(FAILED);
    expect(stdout).toHaveBeenCalledWith("SUMMARY");
    expect(record).toHaveBeenCalledTimes(1);
  });

  it("hands an error to the shared failure reporter and returns what it returns", async () => {
    const { context } = contextOf(false, undefined);
    const error = new Error("no pr");
    vi.mocked(prNumber).mockImplementation(() => {
      throw error;
    });
    vi.mocked(failed).mockReturnValue(7);

    expect(await judgeCommands.precheck?.run(context)).toBe(7);
    expect(failed).toHaveBeenCalledWith(context, error);
    expect(checkedPrecheck).not.toHaveBeenCalled();
  });
});

describe("judge command table", () => {
  it("lists the precheck and the merge commands, taking the merge table unchanged", () => {
    expect(Object.keys(judgeCommands)).toEqual(
      expect.arrayContaining([
        "precheck",
        "declaration",
        "diff",
        "approve",
        "merge",
        "send-back",
      ]),
    );
    expect(judgeCommands.declaration).toBe(declarationCommands.declaration);
    expect(judgeCommands.diff).toBe(diffCommands.diff);
    expect(judgeCommands.approve).toBe(approveCommands.approve);
    expect(judgeCommands.merge).toBe(mergeCommands.merge);
    expect(judgeCommands["send-back"]).toBe(mergeCommands["send-back"]);
  });

  it("declares the precheck's operand, its reviewer flag and the repo flag", () => {
    expect(judgeCommands.precheck?.operand).toBe("pr");
    expect(judgeCommands.precheck?.options).toEqual({
      reviewer: "string",
      repo: "string",
    });
    expect(judgeCommands.precheck?.help?.flags["repo"]).toContain("owner/name");
    expect(judgeCommands.precheck?.summary).toBe(
      "read a PR's verdict: its declared pattern and every gate's result",
    );
    expect(judgeCommands.precheck?.help?.flags["reviewer"]).toContain(
      "it replaces the reviewerLogins of .claude/harness.json",
    );
  });

  it("says light-path's check holds ready and adds no checklist item, and keeps the loop-self-change item sentence", () => {
    const purpose = judgeCommands.precheck?.help?.purpose;
    expect(purpose).toContain(
      "that check holds ready: an activation or judge change with no agreeing verdict for its head is not ready",
    );
    expect(purpose).toContain(
      "It adds no checklist item and no send-back reason.",
    );
    expect(purpose).toContain(
      "While the loop-self-change flag is on, a PR whose idea is a harness idea also gets the item loop-challenge",
    );
  });

  it("says a No flag pull request runs the live-run item, and that its judge-live-run mode decides whether a failure sends the change back", () => {
    const purpose = judgeCommands.precheck?.help?.purpose ?? "";
    expect(purpose).toContain("With a `No flag:` line in its body");
    expect(purpose).toContain(
      "the live run check as the checklist item `live-run`",
    );
    expect(purpose).toContain("`Live run:` comment");
    expect(purpose).toContain(
      "the judge-live-run row of the inventory, audit today",
    );
    expect(purpose).toContain(
      "in enforce, a failure makes the verdict not ready",
    );
  });
});
