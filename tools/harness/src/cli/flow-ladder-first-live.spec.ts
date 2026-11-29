// The flow ladder's time-to-first-live figure as the command prints it, in the text and in the JSON. The report and the reads are mocked (ADR 0098); STARTING_POSITION stays real here, as in the command's own spec.
import { beforeEach, expect, it, vi } from "vitest";
import { ladderReport, type FirstLive } from "../flow/index.js";
import { contextWith } from "./command-support.js";
import { ladder } from "./flow-ladder-command.js";
import { readLadder } from "./flow-ladder-facts.js";

vi.mock("../flow/index.js", () => ({
  ladderReport: vi.fn(),
  STARTING_POSITION: new Date("2026-11-28T23:59:59.999Z"),
}));
vi.mock("./flow-ladder-facts.js", () => ({ readLadder: vi.fn() }));

const ASOF = "2026-12-10T00:00:00.000Z";
const OPEN: FirstLive = {
  product: "ship-an-app",
  from: "2026-11-28",
  live: false,
  days: 12,
  capability: null,
  liveAt: null,
};
const LIVE: FirstLive = {
  product: "ship-an-app",
  from: "2026-11-28",
  live: true,
  days: 7,
  capability: "kb-check",
  liveAt: "2026-12-05",
};

/** The report with no capability listed, so only the time-to-live line varies. */
const reportWith = (firstLive: FirstLive) => ({
  capabilities: [],
  climbs: { overall: { climbs: 0, falls: 0 }, byProduct: {}, weeks: [] },
  problems: [],
  firstLive,
});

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
    proofs: new Map(),
    activations: new Map(),
    skipped: 0,
  });
});

it("says none is live yet and prints the running count, as text", async () => {
  vi.mocked(ladderReport).mockReturnValue(reportWith(OPEN) as never);
  const { context, stdout } = contextOf();

  await ladder.run(context);

  expect(String(stdout.mock.calls[0]?.[0])).toContain(
    "Time to first live capability, ship-an-app: none live yet; 12 days so far, counted from 2026-11-28\n",
  );
});

it("uses the singular for a single day so far", async () => {
  vi.mocked(ladderReport).mockReturnValue(
    reportWith({ ...OPEN, days: 1 }) as never,
  );
  const { context, stdout } = contextOf();

  await ladder.run(context);

  expect(String(stdout.mock.calls[0]?.[0])).toContain(
    "none live yet; 1 day so far, counted from 2026-11-28",
  );
});

it("names the first capability to reach live, its days from 2026-11-28, and its live date, as text", async () => {
  vi.mocked(ladderReport).mockReturnValue(reportWith(LIVE) as never);
  const { context, stdout } = contextOf();

  await ladder.run(context);

  expect(String(stdout.mock.calls[0]?.[0])).toContain(
    "Time to first live capability, ship-an-app: 7 days from 2026-11-28, reached by kb-check on 2026-12-05\n",
  );
});

it("prints the same figure as one JSON field, with no target or pass and fail", async () => {
  vi.mocked(ladderReport).mockReturnValue(reportWith(LIVE) as never);
  const { context, stdout } = contextOf(true);

  await ladder.run(context);

  const printed = JSON.parse(String(stdout.mock.calls[0]?.[0]));
  expect(printed.firstLive).toEqual(LIVE);
  expect(Object.keys(printed.firstLive).sort()).toEqual(
    ["capability", "days", "from", "live", "liveAt", "product"].sort(),
  );
});
