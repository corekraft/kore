import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { minOf } from "./fold.js";
import { slotWaits } from "./slot-wait.js";

// A plain counting stub for the event time, not a spy, so a case can count the stamps read.
// An event's stamp is its time in milliseconds.
const clock = vi.hoisted(() => ({ calls: 0 }));
vi.mock("./github-waits.js", () => ({
  time: (e: { occurredAt: string }) => {
    clock.calls += 1;
    return Number(e.occurredAt);
  },
}));

beforeEach(() => {
  clock.calls = 0;
});

/** The as-of time in milliseconds; every span that is still open runs to it. */
const ASOF = new Date(900_000);

/** An issue.ready event for issue 7 at a time, named by its readiness id. */
function ready(
  ms: number,
  id = `github:issue.ready:7:${ms}`,
  number = 7,
): LedgerEvent {
  return {
    schema: 1,
    id,
    source: "github",
    kind: "issue.ready",
    occurredAt: String(ms),
    recordedAt: String(ms),
    number,
  };
}

/** A session.launch event at a time that names an idea, as a spawn with --idea records it. */
function launch(
  ms: number,
  idea: string | undefined,
  agent = `s${ms}`,
): LedgerEvent {
  return {
    schema: 1,
    id: `session.launch:${agent}:${ms}`,
    source: "terminal",
    kind: "session.launch",
    occurredAt: String(ms),
    recordedAt: String(ms),
    agent,
    role: "writer",
    ...(idea === undefined ? {} : { idea }),
  };
}

// The real fold is spread-free; this double folds the same way, so the site's result is what it passes in.
const fold = vi.hoisted(() => ({
  least: (values: Iterable<number>) => {
    let m = Infinity;
    for (const v of values) {
      m = Math.min(m, v);
    }
    return m;
  },
}));
vi.mock("./fold.js", () => ({ minOf: vi.fn(fold.least) }));

describe("slotWaits: the first spawn through minOf, each stamp read once", () => {
  it("takes a readiness's first spawn through minOf, never spreading the spawns, and ends the span where minOf says", () => {
    vi.mocked(minOf).mockReturnValueOnce(400_000);
    const waits = slotWaits(
      [ready(100_000), launch(500_000, "#7"), launch(300_000, "#7")],
      ASOF,
    );
    expect(minOf).toHaveBeenCalledWith([500_000, 300_000]);
    expect(waits.resolved).toEqual([[100_000, 400_000]]);
  });

  it("reads each event's stamp once", () => {
    slotWaits(
      [ready(100_000), launch(300_000, "#7"), launch(500_000, "#8")],
      ASOF,
    );
    expect(clock.calls).toBe(3);
  });
});

describe("slotWaits: resolved and open spans (plan 18, step 1a)", () => {
  it("returns one resolved span from the readiness to the first spawn for the issue", () => {
    const waits = slotWaits([ready(100_000), launch(300_000, "#7")], ASOF);
    expect(waits.resolved).toEqual([[100_000, 300_000]]);
    expect(waits.open).toEqual([]);
  });

  it("does not move the span when a second spawn follows for the same readiness", () => {
    const waits = slotWaits(
      [ready(100_000), launch(300_000, "#7"), launch(500_000, "#7")],
      ASOF,
    );
    expect(waits.resolved).toEqual([[100_000, 300_000]]);
    expect(waits.open).toEqual([]);
  });

  it("returns one open span running to the as-of time when nothing was spawned", () => {
    const waits = slotWaits([ready(100_000)], ASOF);
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([[100_000, 900_000]]);
  });

  it("ignores a spawn after the as-of time, so the span stays open to as-of", () => {
    const waits = slotWaits([ready(100_000), launch(1_000_000, "#7")], ASOF);
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([[100_000, 900_000]]);
  });

  it("ignores a spawn for another issue, so the span stays open", () => {
    const waits = slotWaits([ready(100_000), launch(300_000, "#8")], ASOF);
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([[100_000, 900_000]]);
  });

  it("accepts an idea written as a bare issue number as well as with its hash", () => {
    const waits = slotWaits([ready(100_000), launch(300_000, "7")], ASOF);
    expect(waits.resolved).toEqual([[100_000, 300_000]]);
  });
});

describe("slotWaits: readiness and spawn matching (plan 18, step 1a)", () => {
  it("ignores a spawn before the readiness, so it does not end the span", () => {
    const waits = slotWaits([launch(50_000, "#7"), ready(100_000)], ASOF);
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([[100_000, 900_000]]);
  });

  it("ignores a spawn that names no idea", () => {
    const waits = slotWaits([ready(100_000), launch(300_000, undefined)], ASOF);
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([[100_000, 900_000]]);
  });

  it("starts a new span for a new readiness after a re-block, and ends the earlier one there", () => {
    const waits = slotWaits(
      [
        ready(100_000, "github:issue.ready:7:a"),
        ready(400_000, "github:issue.ready:7:b"),
        launch(600_000, "#7"),
      ],
      ASOF,
    );
    expect(waits.resolved).toEqual([
      [100_000, 400_000],
      [400_000, 600_000],
    ]);
    expect(waits.open).toEqual([]);
  });

  it("counts a re-poll of the same readiness once, by its id", () => {
    const waits = slotWaits(
      [
        ready(100_000, "github:issue.ready:7:a"),
        ready(100_000, "github:issue.ready:7:a"),
      ],
      ASOF,
    );
    expect(waits.open).toEqual([[100_000, 900_000]]);
  });

  it("ignores a readiness after the as-of time", () => {
    const waits = slotWaits([ready(1_000_000)], ASOF);
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([]);
  });

  it("is pure: the same events and as-of time give the same spans", () => {
    const events = [ready(100_000), launch(300_000, "#7")];
    expect(slotWaits(events, ASOF)).toEqual(slotWaits(events, ASOF));
    expect(events).toHaveLength(2);
  });
});
