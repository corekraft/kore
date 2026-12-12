import { beforeEach, describe, expect, it, vi } from "vitest";
import { componentGatesOf, componentReportOf } from "./component-audit.js";
import { COMPONENT_RULE, type ComponentGate } from "./component-reach.js";
import { NONE_PROVEN } from "./identity.js";
import { assess } from "./verdict.js";

vi.mock("./component-audit.js", () => ({
  componentGatesOf: vi.fn(),
  componentReportOf: vi.fn(),
}));

const PATH = "tools/kore/src/cluster/canary-probe.ts";
const GATE: ComponentGate = {
  file: PATH,
  component: "kore-canary-prober",
  flag: "canary-prober",
};
const AUDIT = {
  rule: COMPONENT_RULE,
  file: PATH,
  detail: "reported, not sent back",
  gate: "kore-canary-prober",
  flags: "canary-prober",
};
const NO_FLAGS = { flags: [], flagPresentAndOff: false };

describe("assess feature-flagged adds the component audit of a reached component", () => {
  beforeEach(() => {
    vi.mocked(componentGatesOf).mockReturnValue([GATE]);
    vi.mocked(componentReportOf).mockReturnValue({ componentAudit: AUDIT });
  });

  it("adds the audit that componentReportOf gives for the reached gates of a mismatch", () => {
    const found = assess("feature-flagged", NO_FLAGS, [], false, NONE_PROVEN);
    expect(componentReportOf).toHaveBeenCalledWith(true, [GATE]);
    expect(found.componentAudit).toBe(AUDIT);
  });

  it("keeps the pattern a mismatch in enforce too, because the reach rule does not pass the pattern yet", () => {
    expect(
      assess(
        "feature-flagged",
        { ...NO_FLAGS, upstreamMode: "enforce" },
        [],
        false,
        NONE_PROVEN,
      ),
    ).toMatchObject({ patternMatches: false });
  });

  it("reads no component gates for another pattern", () => {
    assess("dark-launched", NO_FLAGS, [], false, NONE_PROVEN);
    expect(componentGatesOf).not.toHaveBeenCalled();
  });
});
