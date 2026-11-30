import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { proofActivationWaits, type ProofStart } from "./proof-activation.js";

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
    occurredAt: new Date(ms).toISOString(),
    recordedAt: new Date(ms).toISOString(),
    idea: "12",
    label: `${flag}@${environment}`,
  };
}

/** The ISO time of a millisecond since the epoch, below ten minutes; built by hand, since Date.toISOString costs a microsecond. */
function isoOf(ms: number): string {
  const sec = Math.floor(ms / 1000);
  const pad = (n: number, width: number) => String(n).padStart(width, "0");
  return `1970-01-01T00:${pad(Math.floor(sec / 60), 2)}:${pad(sec % 60, 2)}.${pad(ms % 1000, 3)}Z`;
}

describe("proofActivationWaits over 600k marks on one label", () => {
  it("pairs 300k proofs with the activation after each into 300k resolved spans, without copying the label's marks", () => {
    const proofs = Array.from({ length: 300_000 }, (_, i): ProofStart => ({
      idea: "12",
      flag: FLAG,
      environment: "local",
      at: new Date(2 * i),
    }));
    const events = Array.from({ length: 300_000 }, (_, i): LedgerEvent => {
      const when = isoOf(2 * i + 1);
      return {
        schema: 1,
        id: "flag.activated",
        source: "claude",
        kind: "flag.activated",
        occurredAt: when,
        recordedAt: when,
        idea: "12",
        label: `${FLAG}@local`,
      };
    });
    const waits = proofActivationWaits(proofs, events, WINDOW, ASOF);
    const [local] = waits.environments;
    expect(local?.resolved).toHaveLength(300_000);
    expect(local?.resolved[0]).toEqual([0, 1]);
    expect(local?.resolved.at(-1)).toEqual([599_998, 599_999]);
    expect(local?.open).toEqual([]);
  }, 6000);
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
