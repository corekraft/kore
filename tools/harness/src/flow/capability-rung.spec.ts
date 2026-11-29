// The capability ladder's rung computation, shared by the capability status command and measure's ladder (ADR 0193, spec #2157).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { describe, expect, it } from "vitest";
import {
  CAPABILITY_RUNGS,
  capabilityRung,
  type RungEvidence,
} from "./capability-rung.js";

const NOTHING: RungEvidence = {
  decided: false,
  contract: false,
  built: false,
  proven: false,
  live: false,
};

const upTo = (evidence: Partial<RungEvidence>): RungEvidence => ({
  ...NOTHING,
  ...evidence,
});

describe("capabilityRung", () => {
  it("names the rungs of the ladder from least to most proven", () => {
    expect(CAPABILITY_RUNGS).toEqual([
      "decided",
      "contract",
      "built",
      "proven",
      "live",
    ]);
  });

  it("has no rung for a capability whose decision is not evidenced, whatever else holds", () => {
    expect(capabilityRung(NOTHING)).toBeNull();
    expect(
      capabilityRung(
        upTo({ contract: true, built: true, proven: true, live: true }),
      ),
    ).toBeNull();
  });

  it("is decided once the decision is evidenced and nothing above it is", () => {
    expect(capabilityRung(upTo({ decided: true }))).toBe("decided");
  });

  it("is the highest rung whose evidence holds, so a rung need not be preceded by the ones below it", () => {
    expect(
      capabilityRung(upTo({ decided: true, contract: true, built: true })),
    ).toBe("built");
    expect(capabilityRung(upTo({ decided: true, built: true }))).toBe("built");
    expect(
      capabilityRung(upTo({ decided: true, contract: true, live: true })),
    ).toBe("live");
  });

  it("reaches proven and live only from the evidence each names", () => {
    expect(
      capabilityRung(
        upTo({ decided: true, contract: true, built: true, proven: true }),
      ),
    ).toBe("proven");
    expect(
      capabilityRung(
        upTo({
          decided: true,
          contract: true,
          built: true,
          proven: true,
          live: true,
        }),
      ),
    ).toBe("live");
  });
});
