import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildReport,
  DEFAULT_COST,
  MIN_COMPLETED_IDEAS,
} from "../flow/index.js";
import { isTimestamp } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { flowCommands } from "./flow-commands.js";
import { mainMergeReport } from "./flow-commands-main-merge.js";
import { openLedger } from "./ledger-commands.js";
import { sendBackTierReportLines } from "./flow-lines-send-back-split.js";
import { lightPathOn } from "./flow-light-path.js";
import { mergedSessionReportLines } from "./flow-lines-merged-sessions-report.js";
import { mainMergeLines } from "./flow-lines-main-merge.js";
import {
  contextOf,
  emptyReport,
  ledgerOf,
  NOW,
} from "./flow-commands-support.js";

vi.mock("node:path");
vi.mock("./flow-report-proofs.js", () => ({
  reportProofsOf: vi.fn(() => Promise.resolve([])),
}));
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  buildReport: vi.fn(),
  parseHarnessConfig: vi.fn(),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  isTimestamp: vi.fn(),
}));
vi.mock("./ledger-commands.js");
vi.mock("./flow-merge-stage.js");
vi.mock("./flow-lines-send-back-split.js");
vi.mock("./flow-light-path.js");
vi.mock("./flow-lines-merged-sessions-report.js");
vi.mock("./flow-commands-main-merge.js", () => ({
  mainMergeReport: vi.fn(() => Promise.resolve({})),
}));
vi.mock("./flow-lines-main-merge.js", () => ({
  mainMergeLines: vi.fn(() => ["MAIN-MERGE-SENTINEL"]),
}));

const run = (context: CommandContext) => flowCommands.report?.run(context);

beforeEach(() => {
  vi.mocked(sendBackTierReportLines).mockReturnValue([]);
  vi.mocked(lightPathOn).mockResolvedValue(false);
  vi.mocked(mergedSessionReportLines).mockReturnValue([]);
});

describe("flow report: sessions and agent-minutes per merged change, behind light-path", () => {
  const SPLIT_AT = "2026-11-16T00:00:00Z";
  const figures = {
    at: "2026-11-16T00:00:00.000Z",
    before: {
      merged: 1,
      sessions: 2,
      agentMinutes: 6,
      sessionsPerMerged: 2,
      agentMinutesPerMerged: 6,
    },
    after: {
      merged: 1,
      sessions: 1,
      agentMinutes: 3,
      sessionsPerMerged: 1,
      agentMinutesPerMerged: 3,
    },
  };

  it("asks the report for the sessions split, and prints its lines, with light-path on and a split given", async () => {
    vi.mocked(isTimestamp).mockReturnValue(true);
    vi.mocked(lightPathOn).mockResolvedValue(true);
    ledgerOf();
    const report = emptyReport({ mergedSessionsSplit: figures });
    vi.mocked(buildReport).mockReturnValue(report);
    vi.mocked(mergedSessionReportLines).mockReturnValue([
      "SESSIONS-SPLIT-LINE",
    ]);
    const { context, stdout } = contextOf({ "split-at": SPLIT_AT });

    await run(context);

    expect(buildReport).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        splitAt: new Date(SPLIT_AT),
        sessionsPerMerged: true,
      }),
    );
    expect(mergedSessionReportLines).toHaveBeenCalledWith(
      expect.objectContaining({ mergedSessionsSplit: figures }),
    );
    expect(stdout.mock.calls[0]?.[0]).toContain("SESSIONS-SPLIT-LINE\n");
  });

  it("neither reads light-path nor asks for the split without --split-at", async () => {
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(emptyReport());
    const { context } = contextOf();

    await run(context);

    expect(lightPathOn).not.toHaveBeenCalled();
    expect(buildReport).toHaveBeenCalledWith(
      [],
      expect.not.objectContaining({ sessionsPerMerged: true }),
    );
  });

  it("asks for no sessions split, and prints no sessions line, with light-path off", async () => {
    vi.mocked(isTimestamp).mockReturnValue(true);
    vi.mocked(lightPathOn).mockResolvedValue(false);
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(emptyReport());
    const { context, stdout } = contextOf({ "split-at": SPLIT_AT });

    await run(context);

    expect(buildReport).toHaveBeenCalledWith(
      [],
      expect.not.objectContaining({ sessionsPerMerged: true }),
    );
    expect(mergedSessionReportLines).toHaveBeenCalledWith(
      expect.not.objectContaining({ mergedSessionsSplit: expect.anything() }),
    );
    expect(stdout.mock.calls[0]?.[0]).not.toContain("SESSIONS-SPLIT-LINE");
  });
});

describe("flow report: the split date (#1047)", () => {
  it("passes --split-at through to the report beside the date bounds", async () => {
    vi.mocked(isTimestamp).mockReturnValue(true);
    const { context } = contextOf({
      since: "2026-11-01T00:00:00Z",
      until: "2026-11-30T00:00:00Z",
      "split-at": "2026-11-16T00:00:00Z",
    });
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(emptyReport());

    await run(context);

    expect(buildReport).toHaveBeenCalledWith([], {
      asOf: NOW,
      minCompletedIdeas: MIN_COMPLETED_IDEAS,
      since: new Date("2026-11-01T00:00:00Z"),
      until: new Date("2026-11-30T00:00:00Z"),
      splitAt: new Date("2026-11-16T00:00:00Z"),
      proofs: [],
      cost: DEFAULT_COST,
    });
  });

  it("refuses a --split-at outside the range, naming the fix, and reads nothing", async () => {
    vi.mocked(isTimestamp).mockReturnValue(true);
    const { context, stderr } = contextOf({
      since: "2026-11-10T00:00:00Z",
      "split-at": "2026-11-01T00:00:00Z",
    });

    expect(await run(context)).toBe(2);
    expect(stderr).toHaveBeenCalledWith(
      "Invalid --split-at 2026-11-01T00:00:00.000Z: it is before --since 2026-11-10T00:00:00.000Z. Use a date inside the range, or move --since earlier.\n",
    );
    expect(openLedger).not.toHaveBeenCalled();
  });

  it("prints the tier lines the split module gives, with the report's own tier figures and split", async () => {
    const empty = emptyReport();
    const split = {
      at: "2026-11-16T00:00:00.000Z",
      before: empty.sendBackTiers,
      after: empty.sendBackTiers,
    };
    const report = emptyReport({ sendBackTiersSplit: split });
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(report);
    vi.mocked(sendBackTierReportLines).mockReturnValue(["TIER-AND-SPLIT-LINE"]);
    const { context, stdout } = contextOf();

    await run(context);

    expect(sendBackTierReportLines).toHaveBeenCalledWith(
      expect.objectContaining({
        sendBackTiers: report.sendBackTiers,
        sendBackTiersSplit: split,
      }),
    );
    expect(stdout.mock.calls[0]?.[0]).toContain("TIER-AND-SPLIT-LINE\n");
  });
});

describe("flow report: the re-reviews that follow a merge of main alone, behind verdict-carry", () => {
  const SPLIT_AT = "2026-11-16T00:00:00Z";
  const mainMerge = {
    at: "2026-11-16T00:00:00.000Z",
    before: { reReviews: 1, afterMainMerge: 1, mergeStageWaitSeconds: 40 },
    after: { reReviews: 1, afterMainMerge: 0, mergeStageWaitSeconds: 90 },
  };

  it("prints the lines the main-merge module gives for the figures the command gives", async () => {
    vi.mocked(isTimestamp).mockReturnValue(true);
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(emptyReport());
    vi.mocked(mainMergeReport).mockResolvedValueOnce({ mainMerge });
    const { context, stdout } = contextOf({ "split-at": SPLIT_AT });

    await run(context);

    expect(mainMergeLines).toHaveBeenCalledWith(mainMerge);
    expect(stdout.mock.calls[0]?.[0]).toContain("MAIN-MERGE-SENTINEL\n");
  });

  it("prints no main-merge line when the command gives none, as with the flag off", async () => {
    vi.mocked(isTimestamp).mockReturnValue(true);
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(emptyReport());
    vi.mocked(mainMergeReport).mockResolvedValueOnce({});
    vi.mocked(mainMergeLines).mockClear();
    const { context, stdout } = contextOf({ "split-at": SPLIT_AT });

    await run(context);

    expect(mainMergeLines).not.toHaveBeenCalled();
    expect(stdout.mock.calls[0]?.[0]).not.toContain("MAIN-MERGE-SENTINEL");
  });

  it("carries the figures as mainMerge in the --json report", async () => {
    vi.mocked(isTimestamp).mockReturnValue(true);
    ledgerOf();
    vi.mocked(buildReport).mockReturnValue(emptyReport());
    vi.mocked(mainMergeReport).mockResolvedValueOnce({ mainMerge });
    const { context, stdout } = contextOf({ "split-at": SPLIT_AT }, true);

    await run(context);

    expect(JSON.parse(stdout.mock.calls[0]?.[0] as string)).toMatchObject({
      mainMerge,
    });
  });
});
