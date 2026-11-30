import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Kind, LedgerEvent } from "../ledger/index.js";
import { ownerDecisionWaits } from "./owner-decision-wait.js";

// A plain counting stub for the event time, not a spy: a spy records each call, and the 600k case
// reads 600k stamps. An event's stamp is its time in milliseconds.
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

/** The window is [0, 1000000) milliseconds; the as-of time is 900000. */
const WINDOW: [number, number] = [0, 1_000_000];
const ASOF = new Date(900_000);
const OPEN_WINDOW: [number, number] = [-Infinity, Infinity];
const OWNER = "needs-info";

/** An issue event at a time in milliseconds, with an optional label and issue number. */
function issue(
  ms: number,
  kind: Kind,
  label: string | undefined = OWNER,
  number = 7,
): LedgerEvent {
  return {
    schema: 1,
    id: `${kind}:${number}:${ms}`,
    source: "github",
    kind,
    occurredAt: String(ms),
    recordedAt: String(ms),
    number,
    ...(kind === "issue.closed" ? {} : { label }),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ownerDecisionWaits over 30k events on one issue", () => {
  // Copying an issue's list on each append is quadratic: 30k appends take about 5 s, so
  // this fails at its 2000 ms timeout there, and takes a few milliseconds appending in place.
  it("reads all 30k events of one issue into its one span, reading each stamp once and without copying the issue's list", () => {
    const added = {
      kind: "issue.labelled",
      occurredAt: "1",
      number: 7,
      label: OWNER,
    } as LedgerEvent;
    const events = Array<LedgerEvent>(30_000).fill(added);
    events[29_999] = { ...added, kind: "issue.unlabelled", occurredAt: "2" };
    expect(ownerDecisionWaits(events, WINDOW, ASOF)).toEqual({
      resolved: [[1, 2]],
      open: [],
    });
    expect(clock.calls).toBe(30_000);
  }, 2000);
});

describe("ownerDecisionWaits: resolved and open spans (plan 18)", () => {
  it("returns one resolved span when the owner-wait label is added then removed", () => {
    const waits = ownerDecisionWaits(
      [issue(100_000, "issue.labelled"), issue(300_000, "issue.unlabelled")],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([[100_000, 300_000]]);
    expect(waits.open).toEqual([]);
  });

  it("returns one resolved span when the owner-wait label is added then the issue closes", () => {
    const waits = ownerDecisionWaits(
      [issue(100_000, "issue.labelled"), issue(400_000, "issue.closed")],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([[100_000, 400_000]]);
    expect(waits.open).toEqual([]);
  });

  it("returns one open span running to the as-of time when the label is still on", () => {
    const waits = ownerDecisionWaits(
      [issue(100_000, "issue.labelled")],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([[100_000, 900_000]]);
  });

  it("runs the open span to the as-of time, not to a later event", () => {
    const waits = ownerDecisionWaits(
      [issue(100_000, "issue.labelled")],
      WINDOW,
      new Date(250_000),
    );
    expect(waits.open).toEqual([[100_000, 250_000]]);
  });

  it("opens a second span when the label is added again after its removal", () => {
    const waits = ownerDecisionWaits(
      [
        issue(100_000, "issue.labelled"),
        issue(200_000, "issue.unlabelled"),
        issue(500_000, "issue.labelled"),
      ],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([[100_000, 200_000]]);
    expect(waits.open).toEqual([[500_000, 900_000]]);
  });
});

describe("ownerDecisionWaits: the order of the spans", () => {
  it("sorts the resolved spans by start when they come from issues in reverse order", () => {
    const waits = ownerDecisionWaits(
      [
        issue(300_000, "issue.labelled", OWNER, 5),
        issue(400_000, "issue.unlabelled", OWNER, 5),
        issue(100_000, "issue.labelled", OWNER, 4),
        issue(200_000, "issue.unlabelled", OWNER, 4),
      ],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([
      [100_000, 200_000],
      [300_000, 400_000],
    ]);
    expect(waits.open).toEqual([]);
  });

  it("sorts the open spans by start when they come from issues in reverse order", () => {
    const waits = ownerDecisionWaits(
      [
        issue(600_000, "issue.labelled", OWNER, 3),
        issue(500_000, "issue.labelled", OWNER, 2),
      ],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([
      [500_000, 900_000],
      [600_000, 900_000],
    ]);
  });
});

describe("ownerDecisionWaits: which events start, end and ignore a span", () => {
  it("ignores labels other than the owner-wait label", () => {
    const waits = ownerDecisionWaits(
      [
        issue(100_000, "issue.labelled", "ready-for-agent"),
        issue(200_000, "issue.unlabelled", "ready-for-agent"),
      ],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([]);
  });

  it("does not open a span for a removal with no label on before it", () => {
    const waits = ownerDecisionWaits(
      [issue(100_000, "issue.unlabelled")],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([]);
  });

  it("resolves a span at the close and ignores a label added after the close", () => {
    const waits = ownerDecisionWaits(
      [
        issue(100_000, "issue.labelled"),
        issue(200_000, "issue.closed"),
        issue(300_000, "issue.labelled"),
      ],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([[100_000, 200_000]]);
    expect(waits.open).toEqual([]);
  });

  it("keeps each issue's spans apart when their events interleave", () => {
    const waits = ownerDecisionWaits(
      [
        issue(100_000, "issue.labelled", OWNER, 1),
        issue(150_000, "issue.labelled", OWNER, 2),
        issue(200_000, "issue.unlabelled", OWNER, 1),
      ],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([[100_000, 200_000]]);
    expect(waits.open).toEqual([[150_000, 900_000]]);
  });

  it("ignores events after the as-of time, which the ledger has not reached yet", () => {
    const waits = ownerDecisionWaits(
      [issue(100_000, "issue.labelled"), issue(950_000, "issue.unlabelled")],
      WINDOW,
      ASOF,
    );
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([[100_000, 900_000]]);
  });
});

describe("ownerDecisionWaits: the window and the reads it makes", () => {
  it("clips a span that began before the window to the window's start", () => {
    const waits = ownerDecisionWaits(
      [issue(100_000, "issue.labelled"), issue(400_000, "issue.unlabelled")],
      [200_000, 1_000_000],
      ASOF,
    );
    expect(waits.resolved).toEqual([[200_000, 400_000]]);
    expect(waits.open).toEqual([]);
  });

  it("returns nothing for a span that ends before the window starts", () => {
    const waits = ownerDecisionWaits(
      [issue(100_000, "issue.labelled"), issue(150_000, "issue.unlabelled")],
      [200_000, 1_000_000],
      ASOF,
    );
    expect(waits.resolved).toEqual([]);
    expect(waits.open).toEqual([]);
  });

  it("takes the window and as-of time as inputs and reads no clock", () => {
    const now = vi.spyOn(Date, "now");
    const waits = ownerDecisionWaits(
      [issue(100_000, "issue.labelled")],
      OPEN_WINDOW,
      ASOF,
    );
    expect(now).not.toHaveBeenCalled();
    expect(waits.open).toEqual([[100_000, 900_000]]);
  });
});
