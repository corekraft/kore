import { describe, expect, it } from "vitest";
import * as evidence from "./index.js";

describe("the evidence barrel exposes the cluster check and the writer", () => {
  it("exports the cluster refusal, the writer, the body limit, the change-evidence audit and the judge-evidence findings", () => {
    expect(Object.keys(evidence).sort()).toEqual([
      "BODY_LIMIT",
      "CLUSTER_TOOLS",
      "MISSING_ITEM",
      "evidenceAudits",
      "judgeEvidence",
      "reachesCluster",
      "writeEvidence",
    ]);
    expect(evidence.BODY_LIMIT).toBe(65_536);
  });
});
