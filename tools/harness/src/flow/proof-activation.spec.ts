import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { proofActivationWaits, type ProofStart } from "./proof-activation.js";

// A plain counting stub for the event time, not a spy: a spy records each call, and the large
// case reads 30k stamps. An event's stamp is its time in milliseconds.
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
const FLAG = "export";

/** A recorded live outcome or clearance for a flag in an environment, at a time in milliseconds. */
function proof(
  ms: number,
  environment: string,
  flag = FLAG,
  idea = "12",
): ProofStart {
  return { idea, flag, environment, at: new Date(ms) };
}

/** A flag.activated event at a time in milliseconds, labelled `<flag>@<environment>` as flag activate writes it. */
function activation(ms: number, environment: string, flag = FLAG): LedgerEvent {
  return {
    schema: 1,
    id: `flag.activated:${flag}@${environment}:${ms}`,
    source: "claude",
    kind: "flag.activated",
    occurredAt: String(ms),
    recordedAt: String(ms),
    idea: "12",
    label: `${flag}@${environment}`,
  };
}

describe("proofActivationWaits over 30k marks on one label", () => {
  // Copying a label's marks on each append is quadratic: 30k appends take about 5 s, so this
  // fails at its 2000 ms timeout there, and takes milliseconds appending in place.
  it("ends the proof's span at the first of 30k activations on its label, reading each stamp once and without copying the label's marks", () => {
    const events = Array<LedgerEvent>(30_000).fill(
      activation(200_000, "local"),
    );
    const waits = proofActivationWaits(
      [proof(100_000, "local")],
      events,
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "local", resolved: [[100_000, 200_000]], open: [] },
    ]);
    expect(clock.calls).toBe(30_000);
  }, 2000);
});

describe("proofActivationWaits: resolved and open spans (plan 18)", () => {
  it("returns one resolved span from the proof to the activation in the same environment", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "kore-vps")],
      [activation(400_000, "kore-vps")],
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "kore-vps", resolved: [[100_000, 400_000]], open: [] },
    ]);
  });

  it("does not close the span on an activation in a different environment", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "kore-vps")],
      [activation(300_000, "local")],
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "kore-vps", resolved: [], open: [[100_000, 900_000]] },
    ]);
  });

  it("runs an open span from a proof that is not yet activated to the as-of time", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "local")],
      [],
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "local", resolved: [], open: [[100_000, 900_000]] },
    ]);
  });

  it("runs the open span to the as-of time, not to a later activation", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "local")],
      [activation(400_000, "local")],
      WINDOW,
      new Date(250_000),
    );
    expect(waits.environments).toEqual([
      { environment: "local", resolved: [], open: [[100_000, 250_000]] },
    ]);
  });

  it("does not count an activation recorded before the proof", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "local")],
      [activation(50_000, "local")],
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "local", resolved: [], open: [[100_000, 900_000]] },
    ]);
  });
});

describe("proofActivationWaits: which activation closes a span", () => {
  it("does not close the span on an activation of a different flag in the same environment", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "local", FLAG)],
      [activation(300_000, "local", "search")],
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "local", resolved: [], open: [[100_000, 900_000]] },
    ]);
  });

  it("opens a second span from a proof given after the first span resolved", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "local"), proof(500_000, "local")],
      [activation(200_000, "local")],
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      {
        environment: "local",
        resolved: [[100_000, 200_000]],
        open: [[500_000, 900_000]],
      },
    ]);
  });

  it("does not start a second span from a proof given again while the span is open", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "local"), proof(300_000, "local")],
      [activation(500_000, "local")],
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "local", resolved: [[100_000, 500_000]], open: [] },
    ]);
  });
});

describe("proofActivationWaits: local and kore-vps apart", () => {
  it("returns local and kore-vps spans in separate groups", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "local"), proof(200_000, "kore-vps")],
      [activation(300_000, "local")],
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "kore-vps", resolved: [], open: [[200_000, 900_000]] },
      { environment: "local", resolved: [[100_000, 300_000]], open: [] },
    ]);
  });

  it("gives no group for an environment that has no proof", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "kore-vps")],
      [activation(300_000, "local")],
      WINDOW,
      ASOF,
    );
    expect(waits.environments.map((group) => group.environment)).toEqual([
      "kore-vps",
    ]);
  });
});

describe("proofActivationWaits: the window and the order of the spans", () => {
  it("clips a span to start no earlier than the window", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "local")],
      [activation(300_000, "local")],
      [200_000, 1_000_000],
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "local", resolved: [[200_000, 300_000]], open: [] },
    ]);
  });

  it("drops a span that ends before the window starts", () => {
    const waits = proofActivationWaits(
      [proof(100_000, "local")],
      [activation(150_000, "local")],
      [200_000, 1_000_000],
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "local", resolved: [], open: [] },
    ]);
  });

  it("drops a zero-length span", () => {
    const waits = proofActivationWaits(
      [proof(300_000, "local")],
      [activation(300_000, "local")],
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      { environment: "local", resolved: [], open: [] },
    ]);
  });

  it("sorts the spans by start across flags in one environment", () => {
    const waits = proofActivationWaits(
      [proof(300_000, "local", FLAG), proof(100_000, "local", "search")],
      [
        activation(400_000, "local", FLAG),
        activation(200_000, "local", "search"),
      ],
      WINDOW,
      ASOF,
    );
    expect(waits.environments).toEqual([
      {
        environment: "local",
        resolved: [
          [100_000, 200_000],
          [300_000, 400_000],
        ],
        open: [],
      },
    ]);
  });
});
