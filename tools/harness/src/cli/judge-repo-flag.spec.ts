import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  auditDeclaration,
  diffStat,
  hasSentBack,
  parseDeclaration,
  readPr,
  readPrDiff,
  selectDiff,
  sendBackBody,
} from "../judge/index.js";
import { readRepository } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { fakeLedger } from "./command-support.js";
import { declarationCommands } from "./judge-declaration-command.js";
import { diffCommands } from "./judge-diff-command.js";
import { mergeCommands } from "./judge-merge-commands.js";
import { failed, openJudgeLedger, prNumber, repoOf } from "./judge-shared.js";
import { appModeOf } from "./judge-target.js";
import { readTextOption } from "./text-option.js";
import { contextOf, prView, ROOT } from "./judge-command-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  auditDeclaration: vi.fn(),
  diffStat: vi.fn(),
  hasSentBack: vi.fn(),
  parseDeclaration: vi.fn(),
  readPr: vi.fn(),
  readPrDiff: vi.fn(),
  selectDiff: vi.fn(),
  sendBackBody: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  readRepository: vi.fn(),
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

const ORIGIN = "corekraft/kore";
const UNDERCURRENT = "corekraft/undercurrent";
const SEND_BACK = { reason: "too slow", category: "failed-check" };

beforeEach(() => {
  vi.mocked(prNumber).mockImplementation((operand) => Number(operand));
  vi.mocked(failed).mockImplementation((context, error) => {
    context.deps.stderr(`${(error as Error).message}\n`);
    return 1;
  });
  vi.mocked(readRepository).mockImplementation((options) => ({
    ok: true,
    value: typeof options["repo"] === "string" ? options["repo"] : undefined,
  }));
  vi.mocked(parseDeclaration).mockReturnValue({ ok: false, reason: "no" });
  vi.mocked(auditDeclaration).mockReturnValue({ ok: true });
  vi.mocked(sendBackBody).mockReturnValue("BODY");
  vi.mocked(signedBody).mockReturnValue({ body: "SIGNED" });
  vi.mocked(hasSentBack).mockReturnValue(false);
  vi.mocked(readTextOption).mockResolvedValue({ text: SEND_BACK.reason });
  vi.mocked(readPr).mockResolvedValue(prView({ headSha: "abcdef1234" }));
  vi.mocked(diffStat).mockReturnValue([]);
  vi.mocked(selectDiff).mockReturnValue("DIFF");
});

function sendBackOf(options: Record<string, string>, app: boolean) {
  const { context, run, stdout, stderr } = contextOf("5", options);
  const ledger = fakeLedger([]);
  vi.mocked(repoOf).mockResolvedValue(options["repo"] ?? ORIGIN);
  vi.mocked(appModeOf).mockResolvedValue(app);
  vi.mocked(openJudgeLedger).mockResolvedValue(ledger.ledger);
  return { context, run, stdout, stderr, write: ledger.write };
}

describe("judge send-back --repo", () => {
  it("posts one comment on the named repository and records no send-back event in app mode", async () => {
    const { context, run, stdout, write } = sendBackOf(
      { ...SEND_BACK, repo: UNDERCURRENT },
      true,
    );

    expect(await mergeCommands["send-back"]?.run(context)).toBe(0);
    expect(readPr).toHaveBeenCalledWith(context, ROOT, UNDERCURRENT, 5);
    expect(run.mock.calls).toEqual([
      [
        "gh",
        ["pr", "comment", "5", "--repo", UNDERCURRENT, "--body", "SIGNED"],
        { cwd: ROOT },
      ],
    ]);
    expect(write).not.toHaveBeenCalled();
    expect(stdout).toHaveBeenCalledWith(
      "PR #5 of corekraft/undercurrent: sent back; the reason is on that PR and no send-back event is recorded\n",
    );
  });

  it("records one send-back event on origin in platform mode, as before", async () => {
    const { context, write, stdout } = sendBackOf(
      { ...SEND_BACK, repo: ORIGIN },
      false,
    );

    expect(await mergeCommands["send-back"]?.run(context)).toBe(0);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        number: 5,
        label: "too slow @abcdef1",
        category: "failed-check",
      }),
    );
    expect(stdout).toHaveBeenCalledWith(
      "PR #5: sent back with the reason on the queue\n",
    );
  });
});

describe("judge send-back --repo hints", () => {
  it("names the named repository in the rerun hint when its comment fails", async () => {
    const { context, run, stderr } = sendBackOf(
      { ...SEND_BACK, repo: UNDERCURRENT },
      true,
    );
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "boom" });

    expect(await mergeCommands["send-back"]?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "rerun `harness judge send-back 5 --repo corekraft/undercurrent`",
      ),
    );
  });

  it("names the named repository in the reason's rerun hint", async () => {
    const { context } = sendBackOf({ ...SEND_BACK, repo: UNDERCURRENT }, true);

    await mergeCommands["send-back"]?.run(context);
    expect(readTextOption).toHaveBeenCalledWith(
      expect.objectContaining({
        rerun: "`harness judge send-back 5 --repo corekraft/undercurrent`",
      }),
      expect.anything(),
      expect.anything(),
    );
  });

  it("names the named repository in the category and empty-reason hints", async () => {
    const missing = sendBackOf({ repo: UNDERCURRENT, reason: "x" }, true);
    expect(await mergeCommands["send-back"]?.run(missing.context)).toBe(1);
    expect(missing.stderr).toHaveBeenCalledWith(
      expect.stringContaining("--repo corekraft/undercurrent"),
    );

    const empty = sendBackOf({ ...SEND_BACK, repo: UNDERCURRENT }, true);
    vi.mocked(readTextOption).mockResolvedValueOnce({ text: "  " });
    expect(await mergeCommands["send-back"]?.run(empty.context)).toBe(1);
    expect(empty.stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "A send-back needs a reason. Run `harness judge send-back",
      ),
    );
    expect(empty.stderr).toHaveBeenCalledWith(
      expect.stringContaining("--repo corekraft/undercurrent"),
    );
  });

  it("parses the PR number against a usage that names the named repository", async () => {
    const { context } = sendBackOf({ ...SEND_BACK, repo: UNDERCURRENT }, true);

    await mergeCommands["send-back"]?.run(context);
    expect(prNumber).toHaveBeenCalledWith(
      "5",
      expect.stringContaining("--repo corekraft/undercurrent"),
    );
  });

  it("declares the --repo flag and lists it in its help", () => {
    expect(mergeCommands["send-back"]?.options).toHaveProperty(
      "repo",
      "string",
    );
    expect(mergeCommands["send-back"]?.help.flags).toHaveProperty("repo");
  });
});

describe("judge diff --repo", () => {
  it("reads the diff of the named repository", async () => {
    const { context, stdout } = contextOf("5", { repo: UNDERCURRENT });
    vi.mocked(repoOf).mockResolvedValue(UNDERCURRENT);
    vi.mocked(readPrDiff).mockResolvedValue({ text: "DIFF", local: false });

    expect(await diffCommands.diff?.run(context)).toBe(0);
    expect(readPrDiff).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ root: ROOT, repo: UNDERCURRENT, pr: 5 }),
    );
    expect(stdout).toHaveBeenCalledWith("DIFF");
  });

  it("names the named repository in its gh failure hint", async () => {
    const { context } = contextOf("5", { repo: UNDERCURRENT });
    vi.mocked(repoOf).mockResolvedValue(UNDERCURRENT);
    vi.mocked(readPrDiff).mockResolvedValue({ text: "DIFF", local: false });

    await diffCommands.diff?.run(context);
    expect(readPrDiff).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        fix: expect.stringContaining(
          "harness judge diff 5 --repo corekraft/undercurrent",
        ),
      }),
    );
  });

  it("names the named repository in its no-matching-glob hint", async () => {
    const { context, stderr } = contextOf("5", {
      repo: UNDERCURRENT,
      path: "skills/**",
    });
    vi.mocked(repoOf).mockResolvedValue(UNDERCURRENT);
    vi.mocked(readPrDiff).mockResolvedValue({ text: "DIFF", local: false });

    expect(await diffCommands.diff?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "harness judge diff 5 --repo corekraft/undercurrent --stat",
      ),
    );
  });

  it("declares the --repo flag and lists it in its help", () => {
    expect(diffCommands.diff?.options).toHaveProperty("repo", "string");
    expect(diffCommands.diff?.help.flags).toHaveProperty("repo");
  });
});

describe("judge declaration --repo", () => {
  it("reads the body of the named repository's PR through gh, not stdin, and audits it", async () => {
    const stdin = vi.fn();
    const { context, run } = contextOf("5", { repo: UNDERCURRENT }, false, {
      stdin,
    });
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify({ body: "BODY" }),
      stderr: "",
    });

    expect(await declarationCommands.declaration?.run(context)).toBe(0);
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "view", "5", "--repo", UNDERCURRENT, "--json", "body"],
      { cwd: ROOT },
    );
    expect(stdin).not.toHaveBeenCalled();
    expect(auditDeclaration).toHaveBeenCalledWith("BODY", false);
  });

  it("appends nothing to the ledger in app mode", async () => {
    const { context, run } = contextOf("5", { repo: UNDERCURRENT });
    run.mockResolvedValue({
      code: 0,
      stdout: JSON.stringify({ body: "BODY" }),
      stderr: "",
    });

    await declarationCommands.declaration?.run(context);
    expect(openJudgeLedger).not.toHaveBeenCalled();
  });

  it("names the named repository in its gh failure hint", async () => {
    const { context, run, stderr } = contextOf("5", {
      repo: UNDERCURRENT,
    });
    run.mockResolvedValue({ code: 1, stdout: "", stderr: "boom" });

    expect(await declarationCommands.declaration?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "rerun `harness judge declaration 5 --repo corekraft/undercurrent`",
      ),
    );
  });

  it("refuses a PR number without --repo, and reads no body", async () => {
    const stdin = vi.fn();
    const { context, run, stderr } = contextOf("5", {}, false, { stdin });

    expect(await declarationCommands.declaration?.run(context)).toBe(1);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("--repo"));
    expect(stdin).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("declares the --repo flag, its operand, and lists the flag in its help", () => {
    expect(declarationCommands.declaration?.options).toHaveProperty(
      "repo",
      "string",
    );
    expect(declarationCommands.declaration?.operand).toBe("pr");
    expect(declarationCommands.declaration?.help.flags).toHaveProperty("repo");
  });
});
