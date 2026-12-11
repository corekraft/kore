import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { constraintWindowOf } from "./constraint.js";
import { proofActivationFigures } from "./proof-activation-figures.js";
import { proofActivationWaits, type ProofStart } from "./proof-activation.js";

vi.mock("./constraint.js");
vi.mock("./proof-activation.js");

const ASOF = new Date(9_000);
const EVENTS: LedgerEvent[] = [];
const PROOFS: ProofStart[] = [
  { idea: "12", flag: "export", environment: "vps", at: new Date(1_000) },
];

beforeEach(() => {
  vi.mocked(constraintWindowOf).mockReturnValue([1_000, 9_000]);
  vi.mocked(proofActivationWaits).mockReturnValue({ environments: [] });
});

describe("proofActivationFigures: the wait of each environment in seconds", () => {
  it("adds the resolved and the open wait of an environment into its seconds", () => {
    vi.mocked(proofActivationWaits).mockReturnValue({
      environments: [
        {
          environment: "vps",
          resolved: [[1_000, 3_000]],
          open: [[5_000, 6_500]],
        },
      ],
    });
    expect(
      proofActivationFigures({ events: EVENTS, proofs: PROOFS, asOf: ASOF }),
    ).toEqual({ vps: { seconds: 3.5 } });
  });

  it("gives no figure for an environment that has no proof record", () => {
    expect(
      proofActivationFigures({ events: EVENTS, proofs: [], asOf: ASOF }),
    ).toEqual({});
  });

  it("reads no proofs when none are given, so it gives no figure", () => {
    expect(proofActivationFigures({ events: EVENTS, asOf: ASOF })).toEqual({});
    expect(proofActivationWaits).toHaveBeenCalledWith(
      [],
      EVENTS,
      [1_000, 9_000],
      new Date(9_000),
    );
  });

  it("gives one figure per environment, each under its own name", () => {
    vi.mocked(proofActivationWaits).mockReturnValue({
      environments: [
        { environment: "kore-vps", resolved: [], open: [[1_000, 2_000]] },
        { environment: "local", resolved: [[1_000, 4_000]], open: [] },
      ],
    });
    expect(
      proofActivationFigures({ events: EVENTS, proofs: PROOFS, asOf: ASOF }),
    ).toEqual({
      "kore-vps": { seconds: 1 },
      local: { seconds: 3 },
    });
  });

  it("reads the waits over the window that the flow constraint reads, to that window's end", () => {
    const since = new Date(500);
    const until = new Date(8_000);
    proofActivationFigures({
      events: EVENTS,
      proofs: PROOFS,
      asOf: ASOF,
      since,
      until,
    });
    expect(constraintWindowOf).toHaveBeenCalledWith({
      events: EVENTS,
      proofs: PROOFS,
      asOf: ASOF,
      since,
      until,
    });
    expect(proofActivationWaits).toHaveBeenCalledWith(
      PROOFS,
      EVENTS,
      [1_000, 9_000],
      new Date(9_000),
    );
  });
});
