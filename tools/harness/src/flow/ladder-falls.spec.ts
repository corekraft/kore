import { beforeEach, expect, it, vi } from "vitest";
import type { CapabilityStatus } from "../kb/index.js";
import {
  ladderClimbs,
  ladderFalls,
  type RungHistory,
} from "./ladder-climbs.js";
import { capabilityRung, type CapabilityFacts } from "./ladder-rungs.js";

// ladderFalls takes a capability's rung from capabilityRung, which is mocked here (ADR 0098): each
// facts object reports the rung its timeline gives, so a test sets the rungs a capability holds and
// asserts only what ladderFalls books as falls.

vi.mock("./ladder-rungs.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ladder-rungs.js")>()),
  capabilityRung: vi.fn(),
}));

/** A day of November or December 2026 in UTC, so the tests read as calendar dates. */
const nov = (date: number, hour = 0): Date =>
  new Date(Date.UTC(2026, 10, date, hour));
const dec = (date: number, hour = 0): Date =>
  new Date(Date.UTC(2026, 11, date, hour));

/** The rung a facts object reports from each time on: the last step at or before the as-of time. */
type Timeline = readonly (readonly [Date, CapabilityStatus])[];

/** The timeline each facts object reports, keyed by the object itself. */
const timelines = new Map<CapabilityFacts, Timeline>();

/** A facts object with nothing listed: the mocked rung ignores its items. */
function factsOf(): CapabilityFacts {
  return { items: [], acceptedAdrs: [], proofs: [], activations: [] };
}

beforeEach(() => {
  timelines.clear();
  vi.mocked(capabilityRung).mockImplementation((known, asOf) => {
    const reached = (timelines.get(known) ?? []).filter(
      ([at]) => at.getTime() <= asOf.getTime(),
    );
    return reached.at(-1)?.[1];
  });
});

/** A history that holds the rung `before` from the starting position on, then the rung `after` from `at`. */
function historyOf(
  capability: string,
  products: [string, ...string[]],
  before: CapabilityStatus,
  after: CapabilityStatus,
  at: Date,
): RungHistory {
  const start = factsOf();
  const later = factsOf();
  timelines.set(start, [[nov(20), before]]);
  timelines.set(later, [[at, after]]);
  return {
    capability,
    products,
    observations: [
      { at: nov(20), facts: start },
      { at, facts: later },
    ],
  };
}

it("lists a rung lost after the starting position as one fall, with its capability, first product and the time it was lost", () => {
  const history = historyOf(
    "a",
    ["kore", "ship-an-app"],
    "built",
    "contract",
    dec(2),
  );

  expect(ladderFalls([history])).toEqual([
    { capability: "a", product: "kore", rung: "built", at: dec(2) },
  ]);
});

it("gives one fall per rung lost for a drop of two rungs, the lower rung first, both at the time of the drop", () => {
  const history = historyOf("a", ["kore"], "built", "decided", dec(2));

  expect(ladderFalls([history])).toEqual([
    { capability: "a", product: "kore", rung: "contract", at: dec(2) },
    { capability: "a", product: "kore", rung: "built", at: dec(2) },
  ]);
});

it("reports no fall for a rung climbed, since a climb is never a fall", () => {
  const history = historyOf("a", ["kore"], "contract", "built", dec(2));

  expect(ladderFalls([history])).toEqual([]);
});

it("leaves out a rung lost before the starting position, since the rung held at the start is the one it reads", () => {
  const history = historyOf("a", ["kore"], "built", "decided", nov(25));

  expect(ladderFalls([history])).toEqual([]);
});

it("holds one entry per rung lost across every history, three entries for two rungs and one", () => {
  const histories = [
    historyOf("a", ["kore"], "built", "decided", dec(2)),
    historyOf("b", ["kore"], "contract", "decided", dec(3)),
  ];

  expect(ladderFalls(histories)).toHaveLength(3);
});

it("counts the same falls ladderClimbs reports, and leaves its climbs as they were", () => {
  const histories = [historyOf("a", ["kore"], "built", "decided", dec(2))];

  expect(ladderClimbs(histories)).toEqual({
    overall: { climbs: 0, falls: 2 },
    byProduct: { kore: { climbs: 0, falls: 2 } },
    weeks: [
      {
        week: "2026-11-30",
        overall: { climbs: 0, falls: 2 },
        byProduct: { kore: { climbs: 0, falls: 2 } },
      },
    ],
  });
  expect(ladderFalls(histories)).toHaveLength(2);
});

it("sorts the falls oldest first and then by capability, so a tie reads the same every time", () => {
  const histories = [
    historyOf("a", ["kore"], "built", "contract", dec(2)),
    historyOf("c", ["kore"], "built", "contract", dec(1)),
    historyOf("b", ["kore"], "built", "contract", dec(1)),
  ];

  expect(ladderFalls(histories)).toEqual([
    { capability: "b", product: "kore", rung: "built", at: dec(1) },
    { capability: "c", product: "kore", rung: "built", at: dec(1) },
    { capability: "a", product: "kore", rung: "built", at: dec(2) },
  ]);
});
