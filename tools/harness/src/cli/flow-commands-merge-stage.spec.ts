import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildReport } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { flowCommands } from "./flow-commands.js";
import { parseWindowFlags } from "./flow-commands-flags.js";
import {
  advisorFigureLines,
  costWaitingLines,
  finishLines,
  leadLines,
  mergedSessionReportLines,
  mergeStageLines,
  perMergedChangeLines,
  questionLines,
  reReviewLines,
  reviewHandoffLines,
  reviewMissLines,
  reworkLines,
  sendBackCategoryLines,
  frictionLine,
  metricLine,
} from "./flow-lines.js";
import { writerTierReportLines } from "./flow-lines-tiers.js";
import { mergeStageSplitOn } from "./flow-merge-stage.js";
import { openLedger } from "./ledger-commands.js";
import { contextOf, emptyReport, ledgerOf } from "./flow-commands-support.js";

vi.mock("node:path");
vi.mock("./flow-report-proofs.js", () => ({
  reportProofsOf: vi.fn(() => Promise.resolve([])),
}));
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  buildReport: vi.fn(),
  parseHarnessConfig: vi.fn(),
}));
vi.mock("./ledger-commands.js");
vi.mock("./flow-merge-stage.js");
vi.mock("./flow-commands-flags.js");
vi.mock("./flow-lines.js");
vi.mock("./flow-lines-tiers.js");

const run = (context: CommandContext) => flowCommands.report?.run(context);

const FIGURES = {
  queueWait: { count: 2, p50Seconds: 90, p60Seconds: 90 },
  timeToReviewStart: { count: 2, p50Seconds: 20, p60Seconds: 20 },
  reviewTime: { count: 1, p50Seconds: 60, p60Seconds: 60 },
};

beforeEach(() => {
  vi.mocked(openLedger).mockReset();
  vi.mocked(parseWindowFlags).mockReturnValue({});
  vi.mocked(frictionLine).mockReturnValue("");
  vi.mocked(metricLine).mockReturnValue("");
  vi.mocked(advisorFigureLines).mockReturnValue([]);
  vi.mocked(costWaitingLines).mockReturnValue([]);
  vi.mocked(finishLines).mockReturnValue([]);
  vi.mocked(leadLines).mockReturnValue([]);
  vi.mocked(mergedSessionReportLines).mockReturnValue([]);
  vi.mocked(mergeStageLines).mockReturnValue([]);
  vi.mocked(perMergedChangeLines).mockReturnValue([]);
  vi.mocked(questionLines).mockReturnValue([]);
  vi.mocked(reReviewLines).mockReturnValue([]);
  vi.mocked(reviewHandoffLines).mockReturnValue([]);
  vi.mocked(reviewMissLines).mockReturnValue([]);
  vi.mocked(reworkLines).mockReturnValue([]);
  vi.mocked(sendBackCategoryLines).mockReturnValue([]);
  vi.mocked(writerTierReportLines).mockReturnValue([]);
  ledgerOf();
});

describe("flow report: the merge stage split, behind merge-stage-split", () => {
  it("leaves the split out of the report and its lines out of the text while the flag is off", async () => {
    vi.mocked(mergeStageSplitOn).mockResolvedValue(false);
    vi.mocked(buildReport).mockReturnValue(emptyReport());
    const { context } = contextOf({});

    await run(context);

    expect(buildReport).toHaveBeenCalledWith(
      [],
      expect.not.objectContaining({ mergeStage: true }),
    );
    expect(mergeStageLines).toHaveBeenCalledWith(
      expect.not.objectContaining({ mergeStageSplit: expect.anything() }),
    );
  });

  it("asks the report for the split and prints the lines of its three parts while the flag is on", async () => {
    vi.mocked(mergeStageSplitOn).mockResolvedValue(true);
    vi.mocked(buildReport).mockReturnValue(
      emptyReport({ mergeStageSplit: FIGURES }),
    );
    vi.mocked(mergeStageLines).mockReturnValue(["MERGE-STAGE-LINE"]);
    const { context, stdout } = contextOf({});

    await run(context);

    expect(buildReport).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ mergeStage: true }),
    );
    expect(mergeStageLines).toHaveBeenCalledWith(
      expect.objectContaining({ mergeStageSplit: FIGURES }),
    );
    expect(stdout.mock.calls.join("")).toContain("MERGE-STAGE-LINE");
  });

  it("prints the split as a mergeStageSplit field of the json report while the flag is on", async () => {
    vi.mocked(mergeStageSplitOn).mockResolvedValue(true);
    vi.mocked(buildReport).mockReturnValue(
      emptyReport({ mergeStageSplit: FIGURES }),
    );
    const { context, stdout } = contextOf({}, true);

    await run(context);

    const printed = JSON.parse(stdout.mock.calls.join(""));
    expect(printed.mergeStageSplit).toEqual(FIGURES);
  });
});
