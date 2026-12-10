import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildReport, type MergedSessions } from "../flow/index.js";
import { flowCommands } from "./flow-commands.js";
import { mergedSessionsReport } from "./flow-commands-merged-sessions.js";
import { contextOf, emptyReport, ledgerOf } from "./flow-commands-support.js";
import { mergedSessionLines } from "./flow-lines.js";

vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  buildReport: vi.fn(),
}));
vi.mock("./flow-commands-merged-sessions.js", () => ({
  mergedSessionsReport: vi.fn(),
}));
vi.mock("./flow-lines.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./flow-lines.js")>()),
  mergedSessionLines: vi.fn(),
}));
vi.mock("./ledger-commands.js");

const FIGURES = { at: "2026-01-01T00:00:00.000Z" } as MergedSessions;
const LINE = "Sessions per merged change, split at a time";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(buildReport).mockReturnValue(emptyReport());
  ledgerOf([]);
});

describe("flow report: the split lines reach the output", () => {
  it("prints the lines the split figures produce", async () => {
    const { context, stdout } = contextOf({ "split-at": FIGURES.at });
    vi.mocked(mergedSessionsReport).mockResolvedValue({
      mergedSessions: FIGURES,
    });
    vi.mocked(mergedSessionLines).mockReturnValue([LINE]);

    expect(await flowCommands.report?.run(context)).toBe(0);
    expect(mergedSessionLines).toHaveBeenCalledWith(FIGURES);
    expect(stdout).toHaveBeenCalledWith(expect.stringContaining(LINE));
  });

  it("prints no split line when the split figures are absent", async () => {
    const { context, stdout } = contextOf({ "split-at": FIGURES.at });
    vi.mocked(mergedSessionsReport).mockResolvedValue({});

    expect(await flowCommands.report?.run(context)).toBe(0);
    expect(mergedSessionLines).not.toHaveBeenCalled();
    expect(stdout).toHaveBeenCalledWith(expect.not.stringContaining(LINE));
  });
});
