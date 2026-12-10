import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { mergeStageSplitOn } from "./flow-merge-stage.js";
import { localFlagOn } from "./pr-open-review.js";

vi.mock("./pr-open-review.js");

const contextWith = (root: () => Promise<string>) => {
  const stderr = vi.fn();
  const context = {
    deps: { root, stderr },
  } as unknown as CommandContext;
  return { context, stderr };
};

const rootOf = () => Promise.resolve("/repo");

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
});

describe("mergeStageSplitOn reads the merge-stage-split flag", () => {
  it("returns the flag's value from the local overlay", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    const { context } = contextWith(rootOf);
    await expect(mergeStageSplitOn(context)).resolves.toBe(true);
  });

  it("reads only the merge-stage-split flag from the local overlay", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    const { context } = contextWith(rootOf);
    await mergeStageSplitOn(context);
    expect(localFlagOn).toHaveBeenCalledWith(context, "merge-stage-split");
  });

  it("reads the split as off and says on stderr how to fix a malformed overlay, so the report still prints", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(
      new FlagError("merge-stage-split is not true or false"),
    );
    const { context, stderr } = contextWith(rootOf);
    await expect(mergeStageSplitOn(context)).resolves.toBe(false);
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("merge-stage-split was not read"),
    );
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("infra/environments/local/environment.yaml"),
    );
  });

  it("rethrows an error from the overlay that is not a flag error", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new Error("disk unplugged"));
    const { context } = contextWith(rootOf);
    await expect(mergeStageSplitOn(context)).rejects.toThrow("disk unplugged");
  });

  it("reads the split as off and never opens the overlay when no root resolves", async () => {
    const { context } = contextWith(() =>
      Promise.reject(new Error("not in a checkout")),
    );
    await expect(mergeStageSplitOn(context)).resolves.toBe(false);
    expect(localFlagOn).not.toHaveBeenCalled();
  });
});
