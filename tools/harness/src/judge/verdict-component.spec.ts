import { describe, expect, it } from "vitest";
import { NONE_PROVEN } from "./identity.js";
import { assess } from "./verdict.js";

const PATH = "tools/kore/src/cluster/canary-probe.ts";
const REACHED = {
  flags: [],
  flagPresentAndOff: false,
  componentGates: [
    {
      file: PATH,
      component: "kore-canary-prober",
      flag: "canary-prober",
    },
  ],
};
const MISMATCH =
  "feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay";

describe("assess feature-flagged keeps a component gate in audit mode, whatever the upstream mode", () => {
  it("keeps the mismatch in audit mode and names the file, the component and the flag in the audit", () => {
    const found = assess(
      "feature-flagged",
      { ...REACHED, upstreamMode: "audit" },
      [],
      false,
      NONE_PROVEN,
    );
    expect(found).toMatchObject({
      patternMatches: false,
      patternMismatch: MISMATCH,
    });
    expect(found.componentAudit?.file).toBe(PATH);
    expect(found.componentAudit?.rule).toBe("judge-component-gate");
    expect(found.componentAudit?.detail).toContain("would pass");
    expect(found.componentAudit?.detail).toContain(PATH);
    expect(found.componentAudit?.detail).toContain("kore-canary-prober");
    expect(found.componentAudit?.detail).toContain("canary-prober");
  });

  it("keeps the mismatch even when the upstream rule is enforced, since the component rule has no enforce path yet", () => {
    expect(
      assess(
        "feature-flagged",
        { ...REACHED, upstreamMode: "enforce" },
        [],
        false,
        NONE_PROVEN,
      ),
    ).toMatchObject({ patternMatches: false });
  });

  it("reports no component audit when no component gate was found", () => {
    expect(
      assess(
        "feature-flagged",
        { flags: [], flagPresentAndOff: false, upstreamMode: "audit" },
        [],
      ).componentAudit,
    ).toBeUndefined();
  });

  it("ignores a component gate that is not shaped as a gate", () => {
    expect(
      assess(
        "feature-flagged",
        { flags: [], flagPresentAndOff: false, componentGates: ["probe"] },
        [],
      ).componentAudit,
    ).toBeUndefined();
  });
});
