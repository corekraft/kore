import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isPicked,
  measureLightSample,
  type LightSampleMeasure,
} from "./light-sample.js";
import {
  runLightSample,
  type LightSamplePorts,
  type SampledMerge,
} from "./light-sample-run.js";

vi.mock("./light-sample.js", () => ({
  isPicked: vi.fn<(pr: number) => boolean>(),
  measureLightSample:
    vi.fn<
      (
        merges: readonly { pr: number; mergedAt: Date; ruleBreak: boolean }[],
        now: Date,
      ) => LightSampleMeasure
    >(),
}));

const NOW = new Date("2026-12-10T12:00:00Z");
const CLEAN: LightSampleMeasure = {
  sampled: 60,
  ruleBreaks: 0,
  limitPassed: false,
};
const PASSED: LightSampleMeasure = {
  sampled: 60,
  ruleBreaks: 3,
  limitPassed: true,
};

function merge(pr: number, ruleBreak: boolean | undefined): SampledMerge {
  return {
    pr,
    title: `Light merge ${pr}`,
    url: `https://github.com/corekraft/kore/pull/${pr}`,
    mergedAt: new Date("2026-12-09T00:00:00Z"),
    ruleBreak,
  };
}

function ports(
  merges: readonly SampledMerge[],
  overrides: Partial<LightSamplePorts> = {},
): LightSamplePorts {
  return {
    merges: vi.fn(async () => merges),
    review: vi.fn(async () => ({ ruleBreak: false, findings: [] })),
    lightPathOn: vi.fn(async () => true),
    fileIssue: vi.fn(async () => "https://github.com/corekraft/kore/issues/1"),
    turnOff: vi.fn(async () => "https://github.com/corekraft/kore/pull/2"),
    openIssue: vi.fn(async () => undefined),
    openFlagOff: vi.fn(async () => undefined),
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(isPicked).mockReset();
  vi.mocked(measureLightSample).mockReset();
  vi.mocked(isPicked).mockImplementation((pr) => pr === 7 || pr === 9);
  vi.mocked(measureLightSample).mockReturnValue(CLEAN);
});

describe("runLightSample", () => {
  it("a dry run reviews no merge, turns nothing off and files nothing", async () => {
    const harness = ports([merge(7, undefined)]);

    const run = await runLightSample(harness, NOW, true);

    expect(harness.review).not.toHaveBeenCalled();
    expect(harness.fileIssue).not.toHaveBeenCalled();
    expect(harness.turnOff).not.toHaveBeenCalled();
    expect(run.pending.map((entry) => entry.pr)).toEqual([7]);
    expect(run.dryRun).toBe(true);
  });

  it("reviews each picked merge with no recorded verdict and leaves the rest alone", async () => {
    const harness = ports([
      merge(7, undefined),
      merge(8, undefined),
      merge(9, undefined),
      merge(5, undefined),
    ]);

    await runLightSample(harness, NOW, false);

    expect(harness.review).toHaveBeenCalledTimes(2);
    expect(harness.review).toHaveBeenCalledWith(7);
    expect(harness.review).toHaveBeenCalledWith(9);
  });

  it("does not review a merge whose verdict is already recorded", async () => {
    const harness = ports([merge(7, false)]);

    await runLightSample(harness, NOW, false);

    expect(harness.review).not.toHaveBeenCalled();
  });

  it("counts a reviewed merge with findings as a rule break and a clean one as not", async () => {
    const harness = ports([merge(7, undefined), merge(9, false)], {
      review: vi.fn(async () => ({
        ruleBreak: true,
        findings: ["src/a.ts:1 | rule | the rule | the fix"],
      })),
    });

    await runLightSample(harness, NOW, false);

    const counted = vi.mocked(measureLightSample).mock.calls[0]?.[0];
    expect(counted?.map((entry) => [entry.pr, entry.ruleBreak])).toEqual([
      [7, true],
      [9, false],
    ]);
  });
});

describe("runLightSample at the limit", () => {
  it("turns the flag off and files an issue naming the breaking merge when the limit passes", async () => {
    vi.mocked(measureLightSample).mockReturnValue(PASSED);
    const harness = ports([merge(7, undefined)], {
      review: vi.fn(async () => ({
        ruleBreak: true,
        findings: ["src/a.ts:1 | rule | the rule | the fix"],
      })),
    });

    const run = await runLightSample(harness, NOW, false);

    expect(harness.fileIssue).toHaveBeenCalledWith(
      [
        {
          pr: 7,
          title: "Light merge 7",
          url: "https://github.com/corekraft/kore/pull/7",
          findings: ["src/a.ts:1 | rule | the rule | the fix"],
        },
      ],
      PASSED,
    );
    expect(harness.turnOff).toHaveBeenCalledWith(
      "https://github.com/corekraft/kore/issues/1",
    );
    expect(run.flagOff).toBe("https://github.com/corekraft/kore/pull/2");
  });

  it("files nothing while the limit has not passed", async () => {
    const harness = ports([merge(7, true)]);

    const run = await runLightSample(harness, NOW, false);

    expect(harness.fileIssue).not.toHaveBeenCalled();
    expect(harness.turnOff).not.toHaveBeenCalled();
    expect(run.flagOff).toBeUndefined();
  });

  it("files nothing again once the light-path flag is already off", async () => {
    vi.mocked(measureLightSample).mockReturnValue(PASSED);
    const harness = ports([merge(7, true)], {
      lightPathOn: vi.fn(async () => false),
    });

    await runLightSample(harness, NOW, false);

    expect(harness.fileIssue).not.toHaveBeenCalled();
    expect(harness.turnOff).not.toHaveBeenCalled();
  });

  it("a rerun with the flag still on files no second issue and reuses the open one", async () => {
    vi.mocked(measureLightSample).mockReturnValue(PASSED);
    const harness = ports([merge(7, true)], {
      openIssue: vi.fn(
        async () => "https://github.com/corekraft/kore/issues/1",
      ),
    });

    const run = await runLightSample(harness, NOW, false);

    expect(harness.fileIssue).not.toHaveBeenCalled();
    expect(harness.turnOff).toHaveBeenCalledWith(
      "https://github.com/corekraft/kore/issues/1",
    );
    expect(run.issue).toBe("https://github.com/corekraft/kore/issues/1");
  });

  it("a rerun reuses an open flag-off pull request instead of opening another", async () => {
    vi.mocked(measureLightSample).mockReturnValue(PASSED);
    const harness = ports([merge(7, true)], {
      openFlagOff: vi.fn(
        async () => "https://github.com/corekraft/kore/pull/5",
      ),
    });

    const run = await runLightSample(harness, NOW, false);

    expect(harness.turnOff).not.toHaveBeenCalled();
    expect(run.flagOff).toBe("https://github.com/corekraft/kore/pull/5");
  });
});
