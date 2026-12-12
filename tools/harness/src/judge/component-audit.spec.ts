import { describe, expect, it, vi } from "vitest";
import { componentGatesOf, componentReportOf } from "./component-audit.js";
import { COMPONENT_RULE, type ComponentGate } from "./component-reach.js";

vi.mock("./audit-text.js", () => ({
  fitted: vi.fn((items: readonly string[], separator: string) =>
    items.join(separator),
  ),
}));

const PATH = "tools/kore/src/cluster/canary-probe.ts";
const GATE: ComponentGate = {
  file: PATH,
  component: "kore-canary-prober",
  flag: "canary-prober",
};

describe("componentGatesOf keeps only the component gates that name a file, a component and a flag", () => {
  it("gives the gates of the hint when each one is complete", () => {
    expect(componentGatesOf({ componentGates: [GATE] })).toStrictEqual([GATE]);
  });

  it("gives no gates when one gate has no flag", () => {
    expect(
      componentGatesOf({
        componentGates: [{ file: PATH, component: "kore-canary-prober" }],
      }),
    ).toStrictEqual([]);
  });

  it("gives no gates when the hint names none", () => {
    expect(componentGatesOf({})).toStrictEqual([]);
  });
});

describe("componentReportOf reports a reached component as an audit that names the file, the component and the flag", () => {
  it("names the file, the component and the flag, and states that the report sends nothing back", () => {
    const { componentAudit } = componentReportOf(true, [GATE]);
    expect(componentAudit).toMatchObject({
      rule: COMPONENT_RULE,
      file: PATH,
      gate: "kore-canary-prober",
      flags: "canary-prober",
    });
    expect(componentAudit?.detail).toContain(PATH);
    expect(componentAudit?.detail).toContain("kore-canary-prober");
    expect(componentAudit?.detail).toContain("canary-prober");
    expect(componentAudit?.detail).toContain("reported, not sent back");
  });

  it("lists each flag once, even when two reached gates share it", () => {
    const { componentAudit } = componentReportOf(true, [
      GATE,
      { ...GATE, file: "tools/kore/src/cluster/other-probe.ts" },
    ]);
    expect(componentAudit?.flags).toBe("canary-prober");
  });

  it("reports nothing when the change is not a mismatch", () => {
    expect(componentReportOf(false, [GATE])).not.toHaveProperty(
      "componentAudit",
    );
  });

  it("reports nothing when no component is reached", () => {
    expect(componentReportOf(true, [])).not.toHaveProperty("componentAudit");
  });
});
