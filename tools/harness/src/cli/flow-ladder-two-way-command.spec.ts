// The two-way door share's wiring in `flow ladder` (#2187): the reads it takes, the figure it computes from them, and the message a failed read prints. The ladder's reads and report are mocked (ADR 0098); the command's own wiring is what these specs test.
import { beforeEach, expect, it, vi } from "vitest";
import {
  ladderReport,
  twoWayDoorShare,
  type LadderReport,
  type TwoWayDoorShare,
} from "../flow/index.js";
import { contextWith } from "./command-support.js";
import { ladder } from "./flow-ladder-command.js";
import { readLadder } from "./flow-ladder-facts.js";
import { readTwoWayDoors } from "./flow-ladder-two-way.js";

vi.mock("../flow/index.js", () => ({
  ladderReport: vi.fn(),
  twoWayDoorShare: vi.fn(),
  STARTING_POSITION: new Date("2026-11-28T23:59:59.999Z"),
}));
vi.mock("./flow-ladder-facts.js", () => ({ readLadder: vi.fn() }));
vi.mock("./flow-ladder-default-share.js", () => ({
  readDefaultShare: vi.fn(async () => ({ share: { weeks: [] } })),
  defaultShareLines: vi.fn(() => []),
}));
vi.mock("./flow-ladder-two-way.js", () => ({
  readTwoWayDoors: vi.fn(),
  REVERTS_FROM: "2026-11-08",
}));
vi.mock("./flow-ladder-two-way-print.js", () => ({ twoWayLines: () => [] }));

const ASOF = "2026-12-10T00:00:00.000Z";
const SHARE: TwoWayDoorShare = {
  revertsFrom: "2026-11-08",
  merged: 0,
  declared: 0,
  reverted: 0,
  declaredTwoWayShare: null,
  weeks: [],
};
const MERGE = {
  number: 2653,
  mergedAt: new Date("2026-11-30T04:43:07Z"),
  safetyPattern: "no-behaviour-change",
};
const COMMIT = {
  sha: "a".repeat(40),
  at: "2026-12-01T09:00:00Z",
  message: "x",
};

/** A ladder report with nothing listed, so only the two-way share is under test. */
const EMPTY_REPORT: LadderReport = {
  falls: [],
  capabilities: [],
  climbs: { overall: { climbs: 0, falls: 0 }, byProduct: {}, weeks: [] },
  problems: [],
  firstLive: {
    product: "ship-an-app",
    from: "2026-11-29T00:17:34.000Z",
    live: false,
    days: 0,
    capability: null,
    liveAt: null,
  },
};

/** The command's context, with its output captured. */
function contextOf(json = false) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const context = contextWith(
    { clock: { now: () => new Date(ASOF) }, stdout, stderr },
    {},
    json,
  );
  return { context, stdout, stderr };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readLadder).mockResolvedValue({
    capabilities: [],
    problems: [],
    items: new Map(),
    reverts: [],
    reopens: [],
    closes: new Map(),
    adrs: new Map(),
    proofs: new Map(),
    activations: new Map(),
    skipped: 0,
  });
  vi.mocked(ladderReport).mockReturnValue(EMPTY_REPORT);
  vi.mocked(twoWayDoorShare).mockReturnValue(SHARE);
  vi.mocked(readTwoWayDoors).mockResolvedValue({
    changes: [MERGE],
    commits: [COMMIT],
  });
});

it("computes the two-way door share from the merges and commits it reads, from 2026-11-08", async () => {
  const { context } = contextOf();

  await ladder.run(context);

  expect(twoWayDoorShare).toHaveBeenCalledWith([MERGE], [COMMIT], "2026-11-08");
});

it("prints the two-way door share in the --json figures, under twoWayDoors", async () => {
  const { context, stdout } = contextOf(true);

  await ladder.run(context);

  expect(JSON.parse(String(stdout.mock.calls[0]?.[0])).twoWayDoors).toEqual(
    SHARE,
  );
});

it("reports a failed two-way read on stderr with exit 1, and prints nothing on stdout", async () => {
  vi.mocked(readTwoWayDoors).mockResolvedValue({
    error: "gh pr list failed: HTTP 401. Is gh installed and logged in?",
  });
  const { context, stdout, stderr } = contextOf();

  const code = await ladder.run(context);

  expect(code).toBe(1);
  expect(stdout).not.toHaveBeenCalled();
  expect(stderr).toHaveBeenCalledWith(
    "gh pr list failed: HTTP 401. Is gh installed and logged in?\n",
  );
});
