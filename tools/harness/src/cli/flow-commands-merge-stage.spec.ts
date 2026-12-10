import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildReport } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { flowCommands } from "./flow-commands.js";
import { mergeStageSplitOn } from "./flow-merge-stage.js";
import { openLedger } from "./ledger-commands.js";
import { contextOf, emptyReport, ledgerOf } from "./flow-commands-support.js";

vi.mock("node:path");
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  buildReport: vi.fn(),
  parseHarnessConfig: vi.fn(),
}));
vi.mock("./ledger-commands.js");
vi.mock("./flow-merge-stage.js");

const run = (context: CommandContext) => flowCommands.report?.run(context);

const FIGURES = {
  queueWait: { count: 2, p50Seconds: 90, p60Seconds: 90 },
  timeToReviewStart: { count: 2, p50Seconds: 20, p60Seconds: 20 },
  reviewTime: { count: 1, p50Seconds: 60, p60Seconds: 60 },
};

beforeEach(() => {
  vi.mocked(openLedger).mockReset();
  ledgerOf();
});

describe("flow report: the merge stage split, behind merge-stage-split", () => {
  it("leaves the split out of the report and its lines out of the text while the flag is off", async () => {
    vi.mocked(mergeStageSplitOn).mockResolvedValue(false);
    vi.mocked(buildReport).mockReturnValue(emptyReport());
    const { context, stdout } = contextOf({});

    await run(context);

    expect(buildReport).toHaveBeenCalledWith(
      [],
      expect.not.objectContaining({ mergeStage: true }),
    );
    expect(stdout.mock.calls.join("")).not.toContain("Merge stage,");
  });

  it("asks the report for the split and prints its three parts while the flag is on", async () => {
    vi.mocked(mergeStageSplitOn).mockResolvedValue(true);
    vi.mocked(buildReport).mockReturnValue(
      emptyReport({ mergeStageSplit: FIGURES }),
    );
    const { context, stdout } = contextOf({});

    await run(context);

    expect(buildReport).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ mergeStage: true }),
    );
    const printed = stdout.mock.calls.join("");
    expect(printed).toContain(
      "Merge stage, queue wait: 2 merged changes, p50 90s, p60 90s",
    );
    expect(printed).toContain("Merge stage, review time: 1 merged changes");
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
