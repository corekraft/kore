import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";
import { reviewDeltaOn } from "./review-delta-flag.js";

vi.mock("./pr-open-review.js", () => ({
  REVIEW_DELTA_FLAG: "review-delta",
  localFlagOn:
    vi.fn<(context: CommandContext, flag: string) => Promise<boolean>>(),
}));

let stderr: ReturnType<typeof vi.fn<(text: string) => void>>;
let context: CommandContext;

beforeEach(() => {
  stderr = vi.fn<(text: string) => void>();
  context = { deps: { stderr } } as unknown as CommandContext;
});

describe("reviewDeltaOn reads the review-delta flag", () => {
  it("is on when the local overlay turns review-delta on", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    expect(await reviewDeltaOn(context)).toBe(true);
    expect(localFlagOn).toHaveBeenCalledWith(context, "review-delta");
  });

  it("is off when the overlay has it off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    expect(await reviewDeltaOn(context)).toBe(false);
    expect(stderr).not.toHaveBeenCalled();
  });

  it("is off, with a warning that names the cause, when the overlay cannot be read, so a review still runs as today", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new FlagError("bad overlay"));
    expect(await reviewDeltaOn(context)).toBe(false);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining("bad overlay"));
  });

  it("rethrows an unexpected error", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new TypeError("bug"));
    await expect(reviewDeltaOn(context)).rejects.toThrow("bug");
  });
});
