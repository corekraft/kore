import { describe, expect, it } from "vitest";
import * as evidence from "./index.js";

describe("the evidence barrel exposes the cluster check and the writer", () => {
  it("exports the cluster refusal, the command runner, the argument check, the writer, the body limit, the change-evidence audit and the judge-evidence findings", () => {
    expect(Object.keys(evidence).sort()).toEqual([
      "BODY_LIMIT",
      "CLUSTER_TOOLS",
      "EvidenceReadError",
      "FINDINGS_EXIT",
      "MISSING_ITEM",
      "NO_THROWAWAY_NOTE",
      "SCAN_ARGS",
      "SecretScanError",
      "THROWAWAY_FLAG",
      "changeOf",
      "evidenceArguments",
      "evidenceAudits",
      "evidenceLinkOf",
      "evidenceStatusOf",
      "findingsOf",
      "isDeclarationLine",
      "judgeEvidence",
      "noTestLine",
      "noTestsIn",
      "profileOf",
      "reachesCluster",
      "runCommands",
      "secretLineMessage",
      "secretLines",
      "splitSummary",
      "throwawayPasswordFor",
      "withStdinPipe",
      "writeEvidence",
    ]);
    expect(evidence.BODY_LIMIT).toBe(65_536);
  });
});
