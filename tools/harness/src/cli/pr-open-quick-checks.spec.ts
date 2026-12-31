import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";
import { quickChecksFlagOn, quickChecksOf } from "./pr-open-quick-checks.js";

vi.mock("./pr-open-review.js", () => ({
  localFlagOn:
    vi.fn<(context: CommandContext, flag: string) => Promise<boolean>>(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

const VALID_BODY = "Summary.\n\nSafety pattern: no-behaviour-change\n";

function contextOf() {
  const run = vi.fn(async () => ({ code: 0, stdout: "", stderr: "" }));
  const stderr = vi.fn<(text: string) => void>();
  const context = {
    options: {},
    deps: {
      runner: { run },
      root: () => Promise.resolve("/repo"),
      fs: { readFile: vi.fn(), exists: vi.fn() },
      cwd: "/repo",
      stdout: vi.fn(),
      stderr,
      env: {},
    },
  } as unknown as CommandContext;
  return { context, run, stderr };
}

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
  vi.mocked(localFlagOn).mockResolvedValue(true);
});

describe("pr open quick checks, behind the pr-open-quick-checks flag", () => {
  it("refuses a body with no valid declaration before anything opens", async () => {
    const { context } = contextOf();
    await expect(quickChecksOf(context, "Summary.\n")).rejects.toThrow(
      "PR body declaration",
    );
  });

  it("passes a flagged change whose body is valid, when nothing else fails", async () => {
    const { context } = contextOf();
    await expect(quickChecksOf(context, VALID_BODY)).resolves.toBeUndefined();
  });

  it("does nothing, even for a body with no declaration, while the flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    const { context, run } = contextOf();
    await expect(quickChecksOf(context, "Summary.\n")).resolves.toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  });

  it("warns on stderr and skips the checks when the flag cannot be read", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );
    const { context, run, stderr } = contextOf();
    await expect(quickChecksOf(context, "Summary.\n")).resolves.toBeUndefined();
    expect(run).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("pr-open-quick-checks was not read"),
    );
  });

  it("names the command that called it in the warning when the flag cannot be read", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );
    const { context, stderr } = contextOf();
    await expect(quickChecksFlagOn(context, "pr quick-checks")).resolves.toBe(
      false,
    );
    expect(stderr).toHaveBeenCalledWith(
      "pr-open-quick-checks was not read, so pr quick-checks skips the quick checks: the local overlay is malformed. Fix the local overlay to use it.\n",
    );
  });

  it("rethrows any other error from reading the flag", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new Error("the disk is gone"));
    const { context } = contextOf();
    await expect(quickChecksOf(context, VALID_BODY)).rejects.toThrow(
      "the disk is gone",
    );
  });
});
