import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import {
  buildReport,
  DEFAULT_COST,
  mergedSessions,
  type MergedSessions,
} from "../flow/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import { LIGHT_PATH_FLAG } from "../judge/index.js";
import { flowCommands } from "./flow-commands.js";
import {
  lightPathOn,
  mergedSessionsReport,
} from "./flow-commands-merged-sessions.js";
import {
  contextOf,
  emptyReport,
  ledgerOf,
  NOW,
} from "./flow-commands-support.js";

vi.mock("../flag/index.js", () => ({
  environments: vi.fn(),
  readOverlay: vi.fn(),
}));
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  buildReport: vi.fn(),
  mergedSessions: vi.fn(),
}));
vi.mock("./ledger-commands.js");

const LOCAL = "local";
const SPLIT = "2026-01-01T00:00:00.000Z";
const EVENTS: LedgerEvent[] = [];
const OPTIONS = { asOf: NOW, minCompletedIdeas: 5, cost: DEFAULT_COST };
const FIGURES: MergedSessions = {
  at: SPLIT,
  before: {
    merged: 2,
    sessions: 4,
    agentMinutes: 10,
    sessionsPerMerged: 2,
    agentMinutesPerMerged: 5,
  },
  after: {
    merged: 1,
    sessions: 3,
    agentMinutes: 20,
    sessionsPerMerged: 3,
    agentMinutesPerMerged: 20,
  },
};

function lightPathFlag(on: boolean) {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: LOCAL,
    path: `infra/environments/${LOCAL}/environment.yaml`,
    text: "",
    features: { [LIGHT_PATH_FLAG]: on },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(buildReport).mockReturnValue(emptyReport());
});

describe("lightPathOn: the light-path flag in the local overlay", () => {
  it("is on only when the local overlay sets light-path to true, read from the checkout's root", async () => {
    const { context } = contextOf();
    lightPathFlag(true);

    expect(await lightPathOn(context)).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith(context.deps.fs, "/repo", "local");
  });

  it("is off when the local overlay leaves light-path false", async () => {
    const { context } = contextOf();
    lightPathFlag(false);

    expect(await lightPathOn(context)).toBe(false);
  });

  it("is off when the harness has no local environment, and reads no overlay", async () => {
    const { context } = contextOf();
    vi.mocked(environments).mockResolvedValue([]);

    expect(await lightPathOn(context)).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();
  });

  it("is off when the checkout root cannot be read", async () => {
    const { context, root } = contextOf();
    root.mockRejectedValue(new Error("no root"));

    expect(await lightPathOn(context)).toBe(false);
    expect(environments).not.toHaveBeenCalled();
  });
});

describe("mergedSessionsReport: the split figures only with a split time and the flag on", () => {
  it("adds nothing and reads no flag when no split time is given", async () => {
    const { context } = contextOf();

    expect(await mergedSessionsReport(context, EVENTS, OPTIONS)).toEqual({});
    expect(environments).not.toHaveBeenCalled();
    expect(mergedSessions).not.toHaveBeenCalled();
  });

  it("adds nothing when the flag is off, so the report is unchanged", async () => {
    const { context } = contextOf();
    lightPathFlag(false);

    expect(
      await mergedSessionsReport(context, EVENTS, {
        ...OPTIONS,
        splitAt: new Date(SPLIT),
      }),
    ).toEqual({});
    expect(mergedSessions).not.toHaveBeenCalled();
  });

  it("adds the split figures, over the ledger events and the split time, when the flag is on", async () => {
    const { context } = contextOf();
    lightPathFlag(true);
    const options = { ...OPTIONS, splitAt: new Date(SPLIT) };
    vi.mocked(mergedSessions).mockReturnValue(FIGURES);

    expect(await mergedSessionsReport(context, EVENTS, options)).toEqual({
      mergedSessions: FIGURES,
    });
    expect(mergedSessions).toHaveBeenCalledWith(
      EVENTS,
      options,
      expect.any(Function),
    );
  });

  it("measures a side's agent-minutes by building the report over that side, summing its stage active seconds", async () => {
    const { context } = contextOf();
    lightPathFlag(true);
    vi.mocked(mergedSessions).mockReturnValue(FIGURES);
    vi.mocked(buildReport).mockReturnValue(
      emptyReport({ stages: [{ activeSeconds: 120 }, { activeSeconds: 60 }] }),
    );

    await mergedSessionsReport(context, EVENTS, {
      ...OPTIONS,
      splitAt: new Date(SPLIT),
    });
    const activeSecondsIn = vi.mocked(mergedSessions).mock.calls[0]?.[2];
    const seconds = activeSecondsIn?.([Number.NEGATIVE_INFINITY, 0]);

    expect(seconds).toBe(180);
    expect(buildReport).toHaveBeenCalledWith(EVENTS, {
      ...OPTIONS,
      splitAt: new Date(SPLIT),
      until: new Date(0),
    });
  });
});

describe("flow report: the split figures on the output", () => {
  it("prints the sessions and agent-minutes per merged change beside the split time when the flag is on", async () => {
    const { context, stdout } = contextOf({ "split-at": SPLIT });
    ledgerOf([]);
    lightPathFlag(true);
    vi.mocked(mergedSessions).mockReturnValue(FIGURES);

    expect(await flowCommands.report?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      expect.stringContaining(
        `Sessions per merged change, split at ${SPLIT}: before 2 (4 sessions over 2 merged changes), after 3 (3 sessions over 1 merged change)`,
      ),
    );
  });

  it("prints no split lines when the flag is off, even with a split time", async () => {
    const { context, stdout } = contextOf({ "split-at": SPLIT });
    ledgerOf([]);
    lightPathFlag(false);

    expect(await flowCommands.report?.run(context)).toBe(0);
    expect(stdout).toHaveBeenCalledWith(
      expect.not.stringContaining("Sessions per merged change"),
    );
    expect(mergedSessions).not.toHaveBeenCalled();
  });
});
