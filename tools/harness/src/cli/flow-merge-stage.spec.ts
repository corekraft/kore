import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { mergeStageSplitOn } from "./flow-merge-stage.js";
import { localFlagOn } from "./pr-open-review.js";

vi.mock("./pr-open-review.js");

const context = {} as CommandContext;

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
});

describe("mergeStageSplitOn reads the merge-stage-split flag", () => {
  it("returns the flag's value from the local overlay", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    await expect(mergeStageSplitOn(context)).resolves.toBe(true);
  });

  it("reads only the merge-stage-split flag from the local overlay", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    await mergeStageSplitOn(context);
    expect(localFlagOn).toHaveBeenCalledWith(context, "merge-stage-split");
  });
});
