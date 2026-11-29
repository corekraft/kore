import { describe, expect, it, vi } from "vitest";
import { contextWith } from "./command-support.js";
import { flagStatesOf } from "./flow-constraint-flags.js";
import { limitReadsOf } from "./flow-constraint-limit-reads.js";
import { pullRequestsOf } from "./flow-constraint-pulls.js";

// The two readers are units of their own (ADR 0098): each is stubbed here, so these specs test only how the flow limits' reads are combined and refused.
vi.mock("./flow-constraint-flags.js", () => ({ flagStatesOf: vi.fn() }));
vi.mock("./flow-constraint-pulls.js", () => ({ pullRequestsOf: vi.fn() }));

const ASOF = new Date("2026-11-29T00:00:00Z");
const context = contextWith({});
const FLAGS = [{ flag: "alpha", on: false }];
const PULLS = [
  { number: 3, createdAt: ASOF, issueLabels: ["plan18-measure"], reviews: [] },
];

describe("flow constraint limit reads: the flags and the pull requests together (#2167)", () => {
  it("returns the flags and the pull requests the two readers return", async () => {
    vi.mocked(flagStatesOf).mockResolvedValue(FLAGS);
    vi.mocked(pullRequestsOf).mockResolvedValue(PULLS);
    expect(await limitReadsOf(context, ASOF)).toEqual({
      flags: FLAGS,
      pulls: PULLS,
    });
  });

  it("reads the pull requests as of the given time, through the command's own context", async () => {
    vi.mocked(flagStatesOf).mockResolvedValue(FLAGS);
    vi.mocked(pullRequestsOf).mockResolvedValue(PULLS);
    await limitReadsOf(context, ASOF);
    expect(flagStatesOf).toHaveBeenCalledWith(context);
    expect(pullRequestsOf).toHaveBeenCalledWith(context, ASOF);
  });

  it("refuses with the flags reader's message, and reads no pull requests", async () => {
    vi.mocked(flagStatesOf).mockResolvedValue({ error: "No manifest." });
    vi.mocked(pullRequestsOf).mockClear();
    expect(await limitReadsOf(context, ASOF)).toEqual({
      error: "No manifest.",
    });
    expect(pullRequestsOf).not.toHaveBeenCalled();
  });

  it("refuses with the pull requests reader's message when gh cannot list them", async () => {
    vi.mocked(flagStatesOf).mockResolvedValue(FLAGS);
    vi.mocked(pullRequestsOf).mockResolvedValue({
      error: "gh pr list failed.",
    });
    expect(await limitReadsOf(context, ASOF)).toEqual({
      error: "gh pr list failed.",
    });
  });
});
