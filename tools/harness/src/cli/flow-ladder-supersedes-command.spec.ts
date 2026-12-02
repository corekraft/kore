// The superseding decisions in `flow ladder` (#2777): the not-measured line and the default-share heading that change with decision-supersedes. The ladder's reads and report are mocked (ADR 0098); the command's own printing is what these specs test. With the flag off, the lines are main's, and the command spec pins them.
import { beforeEach, expect, it, vi } from "vitest";
import {
  ladderReport,
  twoWayDoorShare,
  type DefaultShare,
  type LadderReport,
  type TwoWayDoorShare,
} from "../flow/index.js";
import { contextWith } from "./command-support.js";
import { ladder } from "./flow-ladder-command.js";
import {
  defaultShareLines,
  readDefaultShare,
} from "./flow-ladder-default-share.js";
import { readLadder } from "./flow-ladder-facts.js";
import { readTwoWayDoors } from "./flow-ladder-two-way.js";

vi.mock("../flow/index.js", () => ({
  ladderReport: vi.fn(),
  twoWayDoorShare: vi.fn(),
  STARTING_POSITION: new Date("2026-11-28T23:59:59.999Z"),
}));
vi.mock("./flow-ladder-facts.js", () => ({ readLadder: vi.fn() }));
vi.mock("./flow-ladder-default-share.js", () => ({
  readDefaultShare: vi.fn(),
  defaultShareLines: vi.fn(() => []),
}));
vi.mock("./flow-ladder-two-way.js", () => ({
  readTwoWayDoors: vi.fn(),
  REVERTS_FROM: "2026-11-08",
}));
vi.mock("./flow-ladder-two-way-print.js", () => ({ twoWayLines: () => [] }));

const ASOF = "2026-12-10T00:00:00.000Z";
const FALLS_LINE =
  "falls from a flag turned off: the ledger has no flag-off event, so a flag turned off by hand is not counted as a fall";
const REVERTS_LINE =
  "reverts that landed before 2026-11-08: main's commits are read from then, so a revert of a two-way door before it is not counted";
const SUPERSEDING_LINE =
  "superseding decisions: a default that a later decision supersedes is not counted as reverted, since the supersedes link is not read until #2777";
const SHARE: DefaultShare = {
  defaulted: 0,
  answered: 0,
  wouldDefault: 0,
  reverted: 0,
  defaultShare: null,
  weeks: [],
};
const TWO_WAY: TwoWayDoorShare = {
  revertsFrom: "2026-11-08",
  merged: 0,
  declared: 0,
  reverted: 0,
  declaredTwoWayShare: null,
  weeks: [],
};
/** A ladder report with nothing listed, so only the not-measured lines and the heading are under test. */
const REPORT: LadderReport = {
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
const READ = {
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
};

/** The command's context, with its output captured; `json` sets --json. */
function contextOf(json = false) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const context = contextWith(
    { clock: { now: () => new Date(ASOF) }, stdout, stderr },
    {},
    json,
  );
  return { context, stdout };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readLadder).mockResolvedValue(READ);
  vi.mocked(ladderReport).mockReturnValue(REPORT);
  vi.mocked(readTwoWayDoors).mockResolvedValue({ changes: [], commits: [] });
  vi.mocked(twoWayDoorShare).mockReturnValue(TWO_WAY);
  vi.mocked(readDefaultShare).mockResolvedValue({
    share: SHARE,
    supersedes: false,
  });
});

it("keeps the superseding line in the JSON not-measured list while decision-supersedes is off, as on main (#2777)", async () => {
  const { context, stdout } = contextOf(true);

  await ladder.run(context);

  expect(JSON.parse(String(stdout.mock.calls[0]?.[0])).notMeasured).toEqual([
    FALLS_LINE,
    REVERTS_LINE,
    SUPERSEDING_LINE,
  ]);
});

it("drops the superseding line from the JSON not-measured list while decision-supersedes is on, since the counts measure it (#2777)", async () => {
  vi.mocked(readDefaultShare).mockResolvedValue({
    share: SHARE,
    supersedes: true,
  });
  const { context, stdout } = contextOf(true);

  await ladder.run(context);

  expect(JSON.parse(String(stdout.mock.calls[0]?.[0])).notMeasured).toEqual([
    FALLS_LINE,
    REVERTS_LINE,
  ]);
});

it("prints main's default-share heading while decision-supersedes is off (#2777)", async () => {
  const { context } = contextOf();

  await ladder.run(context);

  expect(defaultShareLines).toHaveBeenCalledWith(SHARE, false);
});

it("prints the supersession heading, and ends the text with the not-measured block that omits the superseding line, while decision-supersedes is on (#2777)", async () => {
  vi.mocked(readDefaultShare).mockResolvedValue({
    share: SHARE,
    supersedes: true,
  });
  const { context, stdout } = contextOf();

  await ladder.run(context);

  expect(defaultShareLines).toHaveBeenCalledWith(SHARE, true);
  expect(String(stdout.mock.calls[0]?.[0])).toContain(
    `Not measured:\n  ${FALLS_LINE}\n  ${REVERTS_LINE}\n`,
  );
  expect(String(stdout.mock.calls[0]?.[0])).not.toContain(SUPERSEDING_LINE);
});
