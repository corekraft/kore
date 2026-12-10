import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildReport, type MergedSessions } from "../flow/index.js";
import { flowCommands } from "./flow-commands.js";
import {
  mainMergeReport,
  mergedSessionsReport,
} from "./flow-commands-merged-sessions.js";
import { parseIdeas, parseWindowFlags } from "./flow-commands-flags.js";
import { contextOf, emptyReport, ledgerOf } from "./flow-commands-support.js";
import { mainMergeLines, mergedSessionLines } from "./flow-lines.js";

vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  buildReport: vi.fn(),
  parseHarnessConfig: vi.fn(),
}));
vi.mock("./flow-commands-merged-sessions.js", () => ({
  mainMergeReport: vi.fn(() => Promise.resolve({})),
  mergedSessionsReport: vi.fn(),
}));
vi.mock("./flow-commands-flags.js", () => ({
  parseIdeas: vi.fn(),
  parseWindowFlags: vi.fn(),
}));
vi.mock("./flow-lines.js", () => ({
  advisorFigureLines: vi.fn(() => []),
  costWaitingLines: vi.fn(() => []),
  finishLines: vi.fn(() => []),
  frictionLine: vi.fn(() => ""),
  leadLines: vi.fn(() => []),
  mainMergeLines: vi.fn(() => []),
  mergedSessionLines: vi.fn(),
  metricLine: vi.fn(() => ""),
  perMergedChangeLines: vi.fn(() => []),
  questionLines: vi.fn(() => []),
  reReviewLines: vi.fn(() => []),
  reviewHandoffLines: vi.fn(() => []),
  reviewMissLines: vi.fn(() => []),
  reworkLines: vi.fn(() => []),
  seconds: vi.fn(() => "0s"),
  sendBackCategoryLines: vi.fn(() => []),
  writerTierReportLines: vi.fn(() => []),
}));
vi.mock("./ledger-commands.js");

const EMPTY_SIDE = {
  merged: 0,
  sessions: 0,
  agentMinutes: 0,
  sessionsPerMerged: null,
  agentMinutesPerMerged: null,
};
const AT = "2026-01-01T00:00:00.000Z";
const FIGURES: MergedSessions = {
  at: AT,
  before: EMPTY_SIDE,
  after: EMPTY_SIDE,
};
const LINE = "Sessions per merged change, split at a time";
const MAIN_SIDE = { reReviews: 0, afterMainMerge: 0, mergeStageWaitSeconds: 0 };
const MAIN_LINE =
  "Re-reviews that follow a merge of main alone, split at a time";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(buildReport).mockReturnValue(emptyReport());
  vi.mocked(parseWindowFlags).mockReturnValue({ splitAt: new Date(AT) });
  vi.mocked(parseIdeas).mockReturnValue([]);
  ledgerOf([]);
});

describe("flow report: the split lines reach the output", () => {
  it("prints the lines the split figures produce", async () => {
    const { context, stdout } = contextOf({ "split-at": AT });
    vi.mocked(mergedSessionsReport).mockResolvedValue({
      mergedSessions: FIGURES,
    });
    vi.mocked(mergedSessionLines).mockReturnValue([LINE]);

    expect(await flowCommands.report?.run(context)).toBe(0);
    expect(mergedSessionLines).toHaveBeenCalledWith(FIGURES);
    expect(stdout).toHaveBeenCalledWith(expect.stringContaining(LINE));
  });

  it("prints no split line when the split figures are absent", async () => {
    const { context, stdout } = contextOf({ "split-at": AT });
    vi.mocked(mergedSessionsReport).mockResolvedValue({});

    expect(await flowCommands.report?.run(context)).toBe(0);
    expect(mergedSessionLines).not.toHaveBeenCalled();
    expect(stdout).toHaveBeenCalledWith(expect.not.stringContaining(LINE));
  });

  it("prints the main-merge line the split figures produce, and none when they are absent", async () => {
    const { context, stdout } = contextOf({ "split-at": AT });
    const MAIN_MERGE = { at: AT, before: MAIN_SIDE, after: MAIN_SIDE };
    vi.mocked(mainMergeReport).mockResolvedValue({ mainMerge: MAIN_MERGE });
    vi.mocked(mainMergeLines).mockReturnValue([MAIN_LINE]);

    expect(await flowCommands.report?.run(context)).toBe(0);
    expect(mainMergeLines).toHaveBeenCalledWith(MAIN_MERGE);
    expect(stdout).toHaveBeenCalledWith(expect.stringContaining(MAIN_LINE));

    vi.mocked(mainMergeLines).mockClear();
    vi.mocked(mainMergeReport).mockResolvedValue({});
    expect(await flowCommands.report?.run(context)).toBe(0);
    expect(mainMergeLines).not.toHaveBeenCalled();
  });
});
