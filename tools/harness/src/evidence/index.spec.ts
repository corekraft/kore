import { describe, expect, it } from "vitest";
import * as evidence from "./index.js";

describe("the evidence barrel exposes the cluster check and the writer", () => {
  it("exports the cluster refusal, the writer and the body limit", () => {
    expect(Object.keys(evidence).sort()).toEqual([
      "BODY_LIMIT",
      "CLUSTER_TOOLS",
      "reachesCluster",
      "writeEvidence",
    ]);
    expect(evidence.BODY_LIMIT).toBe(65_536);
  });
});
