import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  runLightSample,
  SAMPLE_LIMIT_PERCENT,
  SAMPLE_MINIMUM,
  type LightSampleRun,
  type LightSamplePorts,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { failed } from "./judge-shared.js";
import { sample, sampleRun } from "./review-sample-command.js";
import { samplePorts } from "./review-sample-io.js";

vi.mock("../judge/index.js", async (original) => ({
  ...(await original<typeof import("../judge/index.js")>()),
  runLightSample:
    vi.fn<
      (
        ports: LightSamplePorts,
        now: Date,
        dryRun: boolean,
      ) => Promise<LightSampleRun>
    >(),
}));
vi.mock("./judge-shared.js", () => ({
  failed: vi.fn<(context: CommandContext, error: unknown) => number>(),
}));
vi.mock("./review-sample-io.js", () => ({
  samplePorts: vi.fn<(context: CommandContext) => Promise<LightSamplePorts>>(),
}));

const NOW = new Date("2026-12-10T12:00:00Z");
const PENDING = {
  pr: 7,
  title: "Light merge 7",
  url: "https://github.com/corekraft/kore/pull/7",
  mergedAt: NOW,
  ruleBreak: undefined,
};
const RUN: LightSampleRun = {
  dryRun: true,
  pending: [PENDING],
  measure: { sampled: 0, ruleBreaks: 0, limitPassed: false },
  breaks: [],
};
const PORTS = {} as LightSamplePorts;
let stdout: ReturnType<typeof vi.fn<(text: string) => void>>;

function contextOf(json = false, dryRun = true): CommandContext {
  return {
    json,
    options: { "dry-run": dryRun },
    deps: {
      env: {},
      clock: { now: () => NOW },
      stdout,
    },
  } as unknown as CommandContext;
}

beforeEach(() => {
  vi.resetAllMocks();
  stdout = vi.fn<(text: string) => void>();
  vi.mocked(samplePorts).mockResolvedValue(PORTS);
  vi.mocked(runLightSample).mockResolvedValue(RUN);
});

describe("review sample runs the sample on the picked merges", () => {
  it("a dry run passes the flag to the sample and prints the merges it would review by title", async () => {
    expect(await sampleRun(contextOf(false, true))).toBe(0);
    expect(runLightSample).toHaveBeenCalledWith(PORTS, NOW, true);
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining(
        "Dry run: would review [Light merge 7](https://github.com/corekraft/kore/pull/7).",
      ),
    );
  });

  it("a live run reviews the pending merges and says so", async () => {
    vi.mocked(runLightSample).mockResolvedValue({ ...RUN, dryRun: false });
    await sampleRun(contextOf(false, false));
    expect(runLightSample).toHaveBeenCalledWith(PORTS, NOW, false);
    expect(stdout).toHaveBeenCalledWith(expect.stringContaining("Reviewed "));
  });

  it("names the issue and the flag-off pull request when the sample turned the light path off", async () => {
    vi.mocked(runLightSample).mockResolvedValue({
      ...RUN,
      dryRun: false,
      issue: "https://github.com/corekraft/kore/issues/9",
      flagOff: "https://github.com/corekraft/kore/pull/10",
    });
    await sampleRun(contextOf(false, false));
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining(
        "Light path turned off: https://github.com/corekraft/kore/pull/10, with issue https://github.com/corekraft/kore/issues/9.",
      ),
    );
  });

  it("prints the run as one JSON object with --json", async () => {
    await sampleRun(contextOf(true));
    expect(stdout).toHaveBeenCalledWith(`${JSON.stringify(RUN)}\n`);
  });

  it("exits 1 through the failure path when the sample throws", async () => {
    vi.mocked(runLightSample).mockRejectedValue(new Error("no ledger"));
    vi.mocked(failed).mockReturnValue(1);
    expect(await sampleRun(contextOf())).toBe(1);
    expect(failed).toHaveBeenCalledOnce();
  });
});

describe("review sample names its limit in its usage", () => {
  it("summarises the sample with its minimum and its percentage", () => {
    expect(sample.summary).toContain(
      `at least ${SAMPLE_MINIMUM} sampled merges`,
    );
    expect(sample.summary).toContain(
      `more than ${SAMPLE_LIMIT_PERCENT} percent`,
    );
  });

  it("states the limit in the help purpose", () => {
    expect(sample.help?.purpose).toContain(`at least ${SAMPLE_MINIMUM} picked`);
    expect(sample.help?.purpose).toContain(
      `more than ${SAMPLE_LIMIT_PERCENT} percent`,
    );
  });
});
