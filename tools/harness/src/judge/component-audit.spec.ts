import { describe, expect, it } from "vitest";
import { NONE_PROVEN } from "./identity.js";
import { assess } from "./verdict.js";

const PATH = "tools/kore/src/cluster/canary-probe.ts";
const REACHED = {
  flags: [],
  flagPresentAndOff: false,
  componentGates: [
    { file: PATH, component: "kore-canary-prober", flag: "canary-prober" },
  ],
};
const MISMATCH =
  "feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay";

describe("assess feature-flagged reports a component reach as an audit that names the file, the component and the flag", () => {
  it("keeps the pattern a mismatch and names the file, the component and the flag", () => {
    const found = assess("feature-flagged", REACHED, [], false, NONE_PROVEN);
    expect(found).toMatchObject({
      patternMatches: false,
      patternMismatch: MISMATCH,
    });
    expect(found.componentAudit).toMatchObject({
      rule: "judge-component-gate",
      file: PATH,
      gate: "kore-canary-prober",
      flags: "canary-prober",
    });
    expect(found.componentAudit?.detail).toContain(PATH);
    expect(found.componentAudit?.detail).toContain("kore-canary-prober");
    expect(found.componentAudit?.detail).toContain("canary-prober");
  });

  it("keeps the pattern a mismatch in enforce too, because the reach rule does not pass the pattern yet", () => {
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

  it("reports no component audit when the hint names no component gate", () => {
    expect(
      assess("feature-flagged", { flags: [], flagPresentAndOff: false }, [])
        .componentAudit,
    ).toBeUndefined();
  });

  it("reports no component audit for another pattern", () => {
    expect(
      assess("dark-launched", { ...REACHED, flagOnlyInLocal: false }, [])
        .componentAudit,
    ).toBeUndefined();
  });
});
