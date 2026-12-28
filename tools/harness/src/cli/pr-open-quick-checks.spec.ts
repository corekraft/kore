import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import {
  contextWith,
  VALID_BODY,
} from "../quick-checks/quick-checks-support.js";
import { localFlagOn } from "./pr-open-review.js";
import { quickChecksOf } from "./pr-open-quick-checks.js";

vi.mock("./pr-open-review.js", () => ({
  localFlagOn:
    vi.fn<(context: CommandContext, flag: string) => Promise<boolean>>(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
  vi.mocked(localFlagOn).mockResolvedValue(true);
});

describe("pr open quick checks, behind the pr-open-quick-checks flag", () => {
  it("refuses a body with no valid declaration before anything opens", async () => {
    const { context } = contextWith([], {});
    await expect(quickChecksOf(context, "Summary.\n")).rejects.toThrow(
      "PR body declaration",
    );
  });

  it("passes a flagged change whose body is valid, when nothing else fails", async () => {
    const { context } = contextWith([], {});
    await expect(quickChecksOf(context, VALID_BODY)).resolves.toBeUndefined();
  });

  it("does nothing, even for a body with no declaration, while the flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    const { context, run } = contextWith([], {});
    await expect(quickChecksOf(context, "Summary.\n")).resolves.toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  });

  it("warns on stderr and skips the checks when the flag cannot be read", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );
    const { context, run, stderr } = contextWith([], {});
    await expect(quickChecksOf(context, "Summary.\n")).resolves.toBeUndefined();
    expect(run).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("pr-open-quick-checks was not read"),
    );
  });

  it("rethrows any other error from reading the flag", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new Error("the disk is gone"));
    const { context } = contextWith([], {});
    await expect(quickChecksOf(context, VALID_BODY)).rejects.toThrow(
      "the disk is gone",
    );
  });
});
