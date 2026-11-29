import { expect, it, vi } from "vitest";
import type { CapabilityStatus } from "../kb/index.js";
import { ladderClimbs, type RungHistory } from "./ladder-climbs.js";
import {
  capabilityRung,
  type CapabilityFacts,
  type LadderItem,
} from "./ladder-rungs.js";

vi.mock("./ladder-rungs.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ladder-rungs.js")>()),
  capabilityRung: vi.fn(),
}));

/** A day of November or December 2026 in UTC, so the tests read as calendar dates. */
const nov = (date: number, hour = 0): Date =>
  new Date(Date.UTC(2026, 10, date, hour));
const dec = (date: number, hour = 0): Date =>
  new Date(Date.UTC(2026, 11, date, hour));

/** A capability's facts with the given listed items and accepted ADR dates. */
function facts(
  items: LadderItem[] = [],
  acceptedAdrs: Date[] = [],
): CapabilityFacts {
  return { items, acceptedAdrs, proofs: [], activations: [] };
}

/** A history of capability "a", in kore, that reads the given facts once, on 2026-11-20. */
const single = (known: CapabilityFacts): RungHistory => ({
  capability: "a",
  products: ["kore"],
  observations: [{ at: nov(20), facts: known }],
});

/** The rung one facts object reports at each time: the last step at or before the as-of time. */
type Timeline = readonly (readonly [Date, CapabilityStatus])[];

/** Makes the mocked capabilityRung report each facts object's timeline, so the rung at a time is the last step reached by then. */
function reportRungs(timelines: ReadonlyMap<CapabilityFacts, Timeline>): void {
  vi.mocked(capabilityRung).mockImplementation((known, asOf) => {
    const reached = (timelines.get(known) ?? []).filter(
      ([at]) => at.getTime() <= asOf.getTime(),
    );
    return reached.at(-1)?.[1];
  });
}

it("counts no climb for a rung held at the starting position", () => {
  const known = facts([{ role: "decision", number: 1, doneAt: nov(20) }]);
  reportRungs(new Map([[known, [[nov(20), "decided"]]]]));

  const climbs = ladderClimbs([single(known)]);

  expect(climbs).toEqual({
    overall: { climbs: 0, falls: 0 },
    byProduct: { kore: { climbs: 0, falls: 0 } },
    weeks: [],
  });
});

it("holds a rung reached on the starting day at the starting position, not as a climb", () => {
  const known = facts([{ role: "decision", number: 1, doneAt: nov(28, 12) }]);
  reportRungs(new Map([[known, [[nov(28, 12), "decided"]]]]));

  const climbs = ladderClimbs([single(known)]);

  expect(climbs.overall).toEqual({ climbs: 0, falls: 0 });
  expect(climbs.weeks).toEqual([]);
});

it("counts each rung climbed after the starting position once, in the week it was crossed", () => {
  const known = facts([
    { role: "decision", number: 1, doneAt: nov(20) },
    { role: "contract", number: 2, doneAt: dec(1) },
    { role: "implementation", number: 3, doneAt: dec(2) },
  ]);
  reportRungs(
    new Map([
      [
        known,
        [
          [nov(20), "decided"],
          [dec(1), "contract"],
          [dec(2), "built"],
        ],
      ],
    ]),
  );

  const climbs = ladderClimbs([single(known)]);

  expect(climbs).toEqual({
    overall: { climbs: 2, falls: 0 },
    byProduct: { kore: { climbs: 2, falls: 0 } },
    weeks: [
      {
        week: "2026-11-30",
        overall: { climbs: 2, falls: 0 },
        byProduct: { kore: { climbs: 2, falls: 0 } },
      },
    ],
  });
});

it("counts decided to built in one week as two climbs, the skipped contract rung included", () => {
  const known = facts([
    { role: "decision", number: 1, doneAt: nov(20) },
    { role: "implementation", number: 2, doneAt: dec(2) },
  ]);
  reportRungs(
    new Map([
      [
        known,
        [
          [nov(20), "decided"],
          [dec(2), "built"],
        ],
      ],
    ]),
  );

  const climbs = ladderClimbs([single(known)]);

  expect(climbs.overall).toEqual({ climbs: 2, falls: 0 });
});

it("reports a rung lost after it was climbed as a fall, never netted against the climbs", () => {
  const before = facts([{ role: "decision", number: 1, doneAt: nov(20) }]);
  const merged = facts([
    { role: "decision", number: 1, doneAt: nov(20) },
    { role: "implementation", number: 2, doneAt: dec(2) },
  ]);
  const reverted = facts([
    { role: "decision", number: 1, doneAt: nov(20) },
    { role: "implementation", number: 2, doneAt: undefined },
  ]);
  reportRungs(
    new Map([
      [before, [[nov(20), "decided"]]],
      [
        merged,
        [
          [nov(20), "decided"],
          [dec(2), "built"],
        ],
      ],
      [reverted, [[nov(20), "decided"]]],
    ]),
  );

  const climbs = ladderClimbs([
    {
      capability: "a",
      products: ["kore"],
      observations: [
        { at: nov(20), facts: before },
        { at: dec(3), facts: merged },
        { at: dec(5), facts: reverted },
      ],
    },
  ]);

  expect(climbs).toEqual({
    overall: { climbs: 2, falls: 2 },
    byProduct: { kore: { climbs: 2, falls: 2 } },
    weeks: [
      {
        week: "2026-11-30",
        overall: { climbs: 2, falls: 2 },
        byProduct: { kore: { climbs: 2, falls: 2 } },
      },
    ],
  });
});

it("credits a capability's climbs and falls to its first listed product only, so products sum to the total", () => {
  const shared = facts([
    { role: "decision", number: 1, doneAt: nov(20) },
    { role: "implementation", number: 2, doneAt: dec(2) },
  ]);
  const opsOnly = facts([
    { role: "decision", number: 3, doneAt: nov(20) },
    { role: "contract", number: 4, doneAt: dec(3) },
  ]);
  reportRungs(
    new Map([
      [
        shared,
        [
          [nov(20), "decided"],
          [dec(2), "built"],
        ],
      ],
      [
        opsOnly,
        [
          [nov(20), "decided"],
          [dec(3), "contract"],
        ],
      ],
    ]),
  );

  const climbs = ladderClimbs([
    {
      capability: "shared",
      products: ["kore", "ops"],
      observations: [{ at: nov(20), facts: shared }],
    },
    {
      capability: "ops-only",
      products: ["ops"],
      observations: [{ at: nov(20), facts: opsOnly }],
    },
  ]);

  expect(climbs.byProduct).toEqual({
    kore: { climbs: 2, falls: 0 },
    ops: { climbs: 1, falls: 0 },
  });
  expect(climbs.overall).toEqual({ climbs: 3, falls: 0 });
});

it("starts each week on Monday in UTC and lists the weeks oldest first", () => {
  const late = facts([
    { role: "decision", number: 1, doneAt: nov(20) },
    { role: "implementation", number: 2, doneAt: dec(6, 23) },
  ]);
  const next = facts([
    { role: "decision", number: 3, doneAt: nov(20) },
    { role: "contract", number: 4, doneAt: dec(7) },
  ]);
  reportRungs(
    new Map([
      [
        late,
        [
          [nov(20), "decided"],
          [dec(6, 23), "built"],
        ],
      ],
      [
        next,
        [
          [nov(20), "decided"],
          [dec(7), "contract"],
        ],
      ],
    ]),
  );

  const climbs = ladderClimbs([
    {
      capability: "next",
      products: ["kore"],
      observations: [{ at: nov(20), facts: next }],
    },
    {
      capability: "late",
      products: ["kore"],
      observations: [{ at: nov(20), facts: late }],
    },
  ]);

  expect(climbs.weeks.map((week) => [week.week, week.overall])).toEqual([
    ["2026-11-30", { climbs: 2, falls: 0 }],
    ["2026-12-07", { climbs: 1, falls: 0 }],
  ]);
});

it("counts a rung of a capability first read after the starting position as a climb from no rung", () => {
  const first = facts([{ role: "decision", number: 1, doneAt: dec(1) }]);
  reportRungs(new Map([[first, [[dec(1), "decided"]]]]));

  const climbs = ladderClimbs([
    {
      capability: "a",
      products: ["kore"],
      observations: [{ at: dec(1), facts: first }],
    },
  ]);

  expect(climbs.overall).toEqual({ climbs: 1, falls: 0 });
});

it("reads each time's facts from the latest observation read by then, whatever order they are listed in", () => {
  const before = facts([{ role: "decision", number: 1, doneAt: nov(20) }]);
  const merged = facts([
    { role: "decision", number: 1, doneAt: nov(20) },
    { role: "implementation", number: 2, doneAt: dec(2) },
  ]);
  reportRungs(
    new Map([
      [before, [[nov(20), "decided"]]],
      [
        merged,
        [
          [nov(20), "decided"],
          [dec(2), "built"],
        ],
      ],
    ]),
  );

  const climbs = ladderClimbs([
    {
      capability: "a",
      products: ["kore"],
      observations: [
        { at: dec(3), facts: merged },
        { at: nov(20), facts: before },
      ],
    },
  ]);

  expect(climbs.weeks).toEqual([
    {
      week: "2026-11-30",
      overall: { climbs: 2, falls: 0 },
      byProduct: { kore: { climbs: 2, falls: 0 } },
    },
  ]);
});

it("reports nothing for an empty set of histories", () => {
  expect(ladderClimbs([])).toEqual({
    overall: { climbs: 0, falls: 0 },
    byProduct: {},
    weeks: [],
  });
});
