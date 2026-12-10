import { describe, expect, it } from "vitest";
import { verdictReport } from "./precheck-pattern.js";

const PATH = "tools/kore/src/cluster/canary-probe.ts";
const COMPONENT = {
  rule: "judge-component-gate",
  file: PATH,
  detail:
    "would pass: canary-probe.ts is reached only through kore-canary-prober",
};
const VERDICT = { patternMatches: false, clusterFacing: false, unverified: [] };

describe("verdictReport reports a component gate as an audit finding, never as a failure", () => {
  it("names the rule, the file and the detail in an audit item", () => {
    expect(
      verdictReport({ ...VERDICT, componentAudit: COMPONENT }, {}).audits,
    ).toStrictEqual([
      {
        item: "judge-component-gate",
        file: PATH,
        detail: COMPONENT.detail,
        fix: expect.any(String),
      },
    ]);
  });

  it("keeps the change's own audits in front of the component one", () => {
    const changes = {
      audits: [
        { item: "file-length", file: "a.ts", detail: "long", fix: "split" },
      ],
    };
    expect(
      verdictReport(
        { ...VERDICT, componentAudit: COMPONENT },
        changes,
      ).audits?.map((a) => a.item),
    ).toStrictEqual(["file-length", "judge-component-gate"]);
  });

  it("leaves no componentAudit key in the report, which carries its audit instead", () => {
    expect(
      verdictReport({ ...VERDICT, componentAudit: COMPONENT }, {}),
    ).not.toHaveProperty("componentAudit");
  });

  it("adds no audit when no component gate was reported", () => {
    expect(
      verdictReport({ ...VERDICT, componentAudit: undefined }, {}).audits,
    ).toBeUndefined();
  });
});
