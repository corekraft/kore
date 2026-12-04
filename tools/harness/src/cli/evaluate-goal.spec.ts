import { beforeEach, describe, expect, it, vi } from "vitest";
import { goalNumbers } from "../goal/index.js";
import { IdeaError } from "../idea/index.js";
import { JudgeError, loopSelfChangeOn } from "../judge/index.js";
import { bundleMainRoot } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { goalReader } from "./evaluate-goal.js";
import { readScorecardSource } from "./flow-scorecard-reads.js";
import { repoOf } from "./judge-shared.js";

vi.mock("../goal/index.js");
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  loopSelfChangeOn: vi.fn(),
}));
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));
vi.mock("./flow-scorecard-reads.js");
vi.mock("./judge-shared.js");

const context = contextWith({ fs: {} });
const CHANGED = new Date("2026-11-01T00:00:00.000Z");
const END = new Date("2026-11-15T00:00:00.000Z");

const numbers = (productOutcomes: number) => ({
  productOutcomes,
  ownerInterrupts: 1,
  factoryShare: { inFlight: 0, factory: 0, share: null, limit: 0.3 },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue("/main");
  vi.mocked(loopSelfChangeOn).mockResolvedValue(true);
  vi.mocked(repoOf).mockResolvedValue("o/r");
  vi.mocked(readScorecardSource).mockImplementation((_c, _r, now) =>
    Promise.resolve({ facts: { at: now.toISOString() } } as never),
  );
  vi.mocked(goalNumbers)
    .mockReturnValueOnce(numbers(4))
    .mockReturnValueOnce(numbers(2));
});

describe("the evaluate command's goal reader", () => {
  it("reads no flag until a goal is asked for", () => {
    goalReader(context);

    expect(bundleMainRoot).not.toHaveBeenCalled();
    expect(loopSelfChangeOn).not.toHaveBeenCalled();
  });

  it("answers nothing while loop-self-change is off, and reads no GitHub", async () => {
    vi.mocked(loopSelfChangeOn).mockResolvedValue(false);

    expect(await goalReader(context)(CHANGED, 14)).toBeUndefined();

    expect(loopSelfChangeOn).toHaveBeenCalledWith(context.deps.fs, "/main");
    expect(readScorecardSource).not.toHaveBeenCalled();
    expect(repoOf).not.toHaveBeenCalled();
  });

  it("takes the flag as off when there is no main checkout to read", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);

    expect(await goalReader(context)(CHANGED, 14)).toBeUndefined();

    expect(loopSelfChangeOn).not.toHaveBeenCalled();
  });

  it("reports an unreadable flag as the evaluation's own refusal", async () => {
    vi.mocked(loopSelfChangeOn).mockRejectedValue(
      new JudgeError("bad overlay"),
    );

    await expect(goalReader(context)(CHANGED, 7)).rejects.toThrow(IdeaError);
  });

  it("reads the window before the change and the equal window after it", async () => {
    const read = goalReader(context);

    expect(await read(CHANGED, 14)).toEqual({
      before: numbers(4),
      after: numbers(2),
    });

    expect(vi.mocked(goalNumbers).mock.calls).toEqual([
      [
        { at: CHANGED.toISOString() },
        { from: "2026-10-18T00:00:00.000Z", to: CHANGED.toISOString() },
      ],
      [
        { at: END.toISOString() },
        { from: CHANGED.toISOString(), to: END.toISOString() },
      ],
    ]);
  });

  it("does not judge a window longer than the scorecard's reads cover", async () => {
    const read = goalReader(context);

    expect(await read(CHANGED, 15)).toEqual({
      unjudged: "the scorecard reads cover a window of at most 14 days",
    });

    expect(readScorecardSource).not.toHaveBeenCalled();
  });

  it("stops the evaluation when the goal cannot be read", async () => {
    vi.mocked(readScorecardSource).mockResolvedValue({ error: "gh failed" });
    const read = goalReader(context);

    await expect(read(CHANGED, 7)).rejects.toThrow(IdeaError);
  });
});
