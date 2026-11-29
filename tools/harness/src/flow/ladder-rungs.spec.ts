import { describe, expect, it } from "vitest";
import {
  capabilityRung,
  firstLiveAt,
  type CapabilityFacts,
  type LadderItem,
} from "./ladder-rungs.js";

/** A date in November 2026, so the tests read as day numbers. */
const at = (day: number): Date => new Date(Date.UTC(2026, 10, day));
const AS_OF = at(20);

/** A capability's facts with nothing recorded yet; each test adds the fact it protects. */
function facts(overrides: Partial<CapabilityFacts> = {}): CapabilityFacts {
  return {
    items: [],
    acceptedAdrs: [],
    proofs: [],
    activations: [],
    ...overrides,
  };
}

/** A listed decision issue, closed at `doneAt` or still open. */
const decision = (doneAt?: Date): LadderItem => ({
  role: "decision",
  number: 1,
  doneAt,
});

/** A listed contract pull request, merged at `doneAt` or still open. */
const contract = (doneAt?: Date): LadderItem => ({
  role: "contract",
  number: 2,
  doneAt,
});

/** A listed implementation pull request, merged at `doneAt` or still open. */
const implementation = (number: number, doneAt?: Date): LadderItem => ({
  role: "implementation",
  number,
  doneAt,
});

/** A capability whose contract and implementations have all merged by day 10. */
const merged = (): LadderItem[] => [
  contract(at(10)),
  implementation(3, at(10)),
];

describe("capabilityRung: the decision and contract facts (plan 18, step 1b)", () => {
  it("has no rung before any fact is recorded, so the capability is not decided", () => {
    expect(capabilityRung(facts(), AS_OF)).toBeUndefined();
  });

  it("reaches decided when its decision issue is closed by the as-of time", () => {
    expect(capabilityRung(facts({ items: [decision(at(10))] }), AS_OF)).toBe(
      "decided",
    );
  });

  it("reaches decided when an accepted ADR decides it, with no decision issue", () => {
    expect(capabilityRung(facts({ acceptedAdrs: [at(10)] }), AS_OF)).toBe(
      "decided",
    );
  });

  it("does not reach decided while its decision issue is still open", () => {
    expect(
      capabilityRung(facts({ items: [decision()] }), AS_OF),
    ).toBeUndefined();
  });

  it("does not count an ADR accepted after the as-of time as deciding it", () => {
    expect(
      capabilityRung(facts({ acceptedAdrs: [at(25)] }), AS_OF),
    ).toBeUndefined();
  });

  it("reaches contract when its contract pull request has merged", () => {
    expect(capabilityRung(facts({ items: [contract(at(10))] }), AS_OF)).toBe(
      "contract",
    );
  });

  it("does not reach contract while its contract pull request is open", () => {
    expect(
      capabilityRung(facts({ items: [contract()] }), AS_OF),
    ).toBeUndefined();
  });
});

describe("capabilityRung: the build fact", () => {
  it("reaches built only when every implementation has merged", () => {
    expect(
      capabilityRung(
        facts({
          items: [
            contract(at(10)),
            implementation(3, at(10)),
            implementation(4, at(11)),
          ],
        }),
        AS_OF,
      ),
    ).toBe("built");
  });

  it("stays at contract while one of its implementations is still open", () => {
    expect(
      capabilityRung(
        facts({
          items: [
            contract(at(10)),
            implementation(3, at(10)),
            implementation(4),
          ],
        }),
        AS_OF,
      ),
    ).toBe("contract");
  });

  it("does not reach built with no implementation listed", () => {
    expect(capabilityRung(facts({ items: [contract(at(10))] }), AS_OF)).toBe(
      "contract",
    );
  });
});

describe("capabilityRung: proof and activation on kore-vps", () => {
  it("reaches proven on a live outcome recorded on kore-vps", () => {
    expect(
      capabilityRung(
        facts({
          items: merged(),
          proofs: [{ environment: "kore-vps", at: at(12) }],
        }),
        AS_OF,
      ),
    ).toBe("proven");
  });

  it("reaches live when the flag is activated on kore-vps", () => {
    expect(
      capabilityRung(
        facts({
          items: merged(),
          proofs: [{ environment: "kore-vps", at: at(12) }],
          activations: [{ environment: "kore-vps", at: at(15) }],
        }),
        AS_OF,
      ),
    ).toBe("live");
  });
});

describe("capabilityRung: local proof and activation", () => {
  it("counts a local outcome for nothing above built", () => {
    expect(
      capabilityRung(
        facts({
          items: merged(),
          proofs: [{ environment: "local", at: at(12) }],
        }),
        AS_OF,
      ),
    ).toBe("built");
  });

  it("counts a local activation for nothing above built", () => {
    expect(
      capabilityRung(
        facts({
          items: merged(),
          proofs: [{ environment: "local", at: at(12) }],
          activations: [{ environment: "local", at: at(15) }],
        }),
        AS_OF,
      ),
    ).toBe("built");
  });
});

describe("capabilityRung: the highest rung held", () => {
  it("reads the highest rung held, so a skipped rung still counts", () => {
    expect(
      capabilityRung(
        facts({ activations: [{ environment: "kore-vps", at: at(15) }] }),
        AS_OF,
      ),
    ).toBe("live");
  });
});

describe("capabilityRung: the as-of time is the cutoff", () => {
  it("does not count a fact dated after the as-of time", () => {
    const later = facts({
      items: [contract(at(10)), implementation(3, at(25))],
    });
    expect(capabilityRung(later, AS_OF)).toBe("contract");
  });

  it("gives the later rung once the as-of time passes the last fact", () => {
    const later = facts({
      items: [contract(at(10)), implementation(3, at(25))],
    });
    expect(capabilityRung(later, at(25))).toBe("built");
  });

  it("counts a fact dated exactly at the as-of time", () => {
    expect(capabilityRung(facts({ items: [decision(AS_OF)] }), AS_OF)).toBe(
      "decided",
    );
  });
});

describe("firstLiveAt: the first moment a capability is live", () => {
  it("is undefined while no flag has been activated on kore-vps", () => {
    expect(firstLiveAt(facts())).toBeUndefined();
  });

  it("is the time of the flag's activation on kore-vps", () => {
    expect(
      firstLiveAt(
        facts({ activations: [{ environment: "kore-vps", at: at(12) }] }),
      ),
    ).toEqual(at(12));
  });

  it("is the earliest kore-vps activation, whatever order the records come in", () => {
    expect(
      firstLiveAt(
        facts({
          activations: [
            { environment: "kore-vps", at: at(15) },
            { environment: "kore-vps", at: at(12) },
          ],
        }),
      ),
    ).toEqual(at(12));
  });

  it("ignores a local activation, which never makes a capability live", () => {
    expect(
      firstLiveAt(
        facts({ activations: [{ environment: "local", at: at(3) }] }),
      ),
    ).toBeUndefined();
  });
});
