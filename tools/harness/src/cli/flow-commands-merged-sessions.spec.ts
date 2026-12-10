import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, readOverlay } from "../flag/index.js";
import {
  buildReport,
  DEFAULT_COST,
  mergedSessions,
  type MergedSessions,
} from "../flow/index.js";
import { LIGHT_PATH_FLAG } from "../judge/index.js";
import type { LedgerEvent } from "../ledger/index.js";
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

const SPLIT = new Date("2026-01-01T00:00:00.000Z");
const EVENTS: LedgerEvent[] = [];
const BASE = { asOf: NOW, minCompletedIdeas: 5, cost: DEFAULT_COST };
const OPTIONS = { ...BASE, splitAt: SPLIT };
const SIDE = {
  merged: 1,
  sessions: 1,
  agentMinutes: 5,
  sessionsPerMerged: 1,
  agentMinutesPerMerged: 5,
};
const FIGURES: MergedSessions = {
  at: SPLIT.toISOString(),
  before: SIDE,
  after: SIDE,
};

function lightPathFlag(on: boolean) {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features: { [LIGHT_PATH_FLAG]: on },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(buildReport).mockReturnValue(emptyReport());
});

describe("lightPathOn: the light-path flag in the local overlay", () => {
  it("is on only when the local overlay sets light-path to true", async () => {
    const { context } = contextOf();
    lightPathFlag(true);
    expect(await lightPathOn(context)).toBe(true);
    lightPathFlag(false);
    expect(await lightPathOn(context)).toBe(false);
  });

  it("is off when the harness has no local environment or its root cannot be read", async () => {
    const { context } = contextOf();
    vi.mocked(environments).mockResolvedValue([]);
    expect(await lightPathOn(context)).toBe(false);
    expect(readOverlay).not.toHaveBeenCalled();

    const { context: rootless, root } = contextOf();
    root.mockRejectedValue(new Error("no root"));
    expect(await lightPathOn(rootless)).toBe(false);
  });
});

describe("mergedSessionsReport: the split figures only with a split time and the flag on", () => {
  it("adds nothing when no split time is given, or when the flag is off", async () => {
    const { context } = contextOf();
    lightPathFlag(false);

    expect(await mergedSessionsReport(context, EVENTS, BASE)).toEqual({});
    expect(await mergedSessionsReport(context, EVENTS, OPTIONS)).toEqual({});
    expect(mergedSessions).not.toHaveBeenCalled();
  });

  it("adds the split figures, and measures each side's agent-minutes by building the report over that side", async () => {
    const { context } = contextOf();
    lightPathFlag(true);
    vi.mocked(mergedSessions).mockReturnValue(FIGURES);
    vi.mocked(buildReport).mockReturnValue(
      emptyReport({ stages: [{ activeSeconds: 120 }, { activeSeconds: 60 }] }),
    );

    expect(await mergedSessionsReport(context, EVENTS, OPTIONS)).toEqual({
      mergedSessions: FIGURES,
    });
    expect(mergedSessions).toHaveBeenCalledWith(
      EVENTS,
      OPTIONS,
      expect.any(Function),
    );
    const activeSecondsIn = vi.mocked(mergedSessions).mock.calls[0]?.[2];
    expect(activeSecondsIn?.([Number.NEGATIVE_INFINITY, 0])).toBe(180);
    expect(buildReport).toHaveBeenCalledWith(EVENTS, {
      ...OPTIONS,
      until: new Date(0),
    });
  });
});

describe("flow report: the split lines on the output", () => {
  it("prints the split lines when the flag is on and a split time is given", async () => {
    const on = contextOf({ "split-at": SPLIT.toISOString() });
    ledgerOf([]);
    lightPathFlag(true);
    vi.mocked(mergedSessions).mockReturnValue(FIGURES);

    expect(await flowCommands.report?.run(on.context)).toBe(0);
    expect(on.stdout).toHaveBeenCalledWith(
      expect.stringContaining(
        `Sessions per merged change, split at ${SPLIT.toISOString()}`,
      ),
    );
  });
});
