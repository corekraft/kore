import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  JudgeError,
  diffStat,
  readPrDiff,
  selectDiff,
} from "../judge/index.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";
import { diffCommands } from "./judge-diff-command.js";
import { releaseProofCommands } from "./judge-release-proof-command.js";
import { contextOf, REPO, ROOT } from "./judge-command-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  diffStat: vi.fn(),
  readPrDiff: vi.fn(),
  selectDiff: vi.fn(),
}));
vi.mock("./judge-shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./judge-shared.js")>()),
  failed: vi.fn(),
  prNumber: vi.fn(),
  repoOf: vi.fn(),
}));

vi.mock("./judge-release-proof-command.js", () => ({
  releaseProofCommands: { "release-proof": { summary: "the proof" } },
}));

const RAW = "diff --git a/a.ts b/a.ts\n+x\n";
const STAT = [
  { path: "a.ts", added: 3, removed: 1 },
  { path: "docs/b.md", added: 10, removed: 0 },
];

const messageContaining = (text: string): Error =>
  expect.objectContaining({
    message: expect.stringContaining(text),
  }) as Error;

function setup(options: Record<string, string | boolean> = {}, json = false) {
  const made = contextOf("42", options, json);
  vi.mocked(readPrDiff).mockResolvedValue({ text: RAW, local: false });
  return made;
}

beforeEach(() => {
  vi.mocked(failed).mockReturnValue(1);
  vi.mocked(prNumber).mockReturnValue(42);
  vi.mocked(repoOf).mockResolvedValue(REPO);
  vi.mocked(selectDiff).mockReturnValue("SELECTED");
  vi.mocked(diffStat).mockReturnValue(STAT);
});

describe("the read commands of the judge", () => {
  it("holds release-proof beside diff", () => {
    expect(diffCommands["release-proof"]).toBe(
      releaseProofCommands["release-proof"],
    );
  });
});

describe("harness judge diff", () => {
  it("reads the PR diff through the shared reader, which falls back to local git for a too-large diff, and prints the selected files' diff", async () => {
    const { context, run, stdout } = setup({ path: "src/**" });

    expect(await diffCommands.diff?.run(context)).toBe(0);
    expect(readPrDiff).toHaveBeenCalledExactlyOnceWith(context.deps.runner, {
      root: ROOT,
      repo: REPO,
      pr: 42,
      fix: "Check `gh auth status` and the PR number, then rerun `harness judge diff 42`.",
    });
    expect(run).not.toHaveBeenCalled();
    expect(selectDiff).toHaveBeenCalledWith(RAW, ["src/**"]);
    expect(stdout).toHaveBeenCalledWith("SELECTED");
  });

  it("splits --path on commas into several globs, and passes none when it is absent", async () => {
    await diffCommands.diff?.run(setup({ path: "a/**, b.md" }).context);
    expect(selectDiff).toHaveBeenLastCalledWith(RAW, ["a/**", "b.md"]);

    await diffCommands.diff?.run(setup().context);
    expect(selectDiff).toHaveBeenLastCalledWith(RAW, []);
  });

  it("prints one line per file under --stat, and no diff text", async () => {
    const { context, stdout } = setup({ stat: true });

    expect(await diffCommands.diff?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      "a.ts | +3 -1\ndocs/b.md | +10 -0\n2 files changed\n",
    );
    expect(selectDiff).not.toHaveBeenCalled();
  });

  it("prints the stat as JSON under --stat --json", async () => {
    const { context, stdout } = setup({ stat: true }, true);

    await diffCommands.diff?.run(context);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ pr: 42, files: STAT })}\n`,
    );
  });

  it("prints the files and the selected diff as JSON under --json", async () => {
    const { context, stdout } = setup({}, true);

    await diffCommands.diff?.run(context);
    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ pr: 42, files: STAT, diff: "SELECTED" })}\n`,
    );
  });

  it("fails naming the globs when none of them matches a file", async () => {
    const { context, stdout, stderr } = setup({ path: "nope/**" });
    vi.mocked(diffStat).mockReturnValue([]);

    expect(await diffCommands.diff?.run(context)).toBe(1);
    expect(stdout).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(context, messageContaining("nope/**"));
    expect(stderr).not.toHaveBeenCalled();
  });

  it("fails naming the step when the diff cannot be read", async () => {
    const { context, stdout } = setup();
    vi.mocked(readPrDiff).mockRejectedValue(new JudgeError("not found"));

    expect(await diffCommands.diff?.run(context)).toBe(1);
    expect(stdout).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith(
      context,
      messageContaining("not found"),
    );
  });
});
