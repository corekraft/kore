import { describe, expect, it, vi } from "vitest";
import { IdeaError } from "../idea/index.js";
import { parseOutcome } from "./model.js";

vi.mock("./run.js");

const clearance = {
  kind: "verification",
  source: "release-gate-clearance",
  result: "confirmed",
  evidence: "local run L17 trace E42",
  summary: "The flagged path worked locally.",
  flag: "ingress-agentgateway",
  environment: "local",
};

describe("parseOutcome and a release gate clearance", () => {
  it("accepts a confirmed verification of a flag recorded in local", () => {
    expect(parseOutcome(clearance)).toEqual({
      kind: "verification",
      source: "release-gate-clearance",
      result: "confirmed",
      evidence: "local run L17 trace E42",
      summary: "The flagged path worked locally.",
      flag: { name: "ingress-agentgateway", environment: "local" },
    });
  });

  it.each([
    [
      { kind: "experiment" },
      "--source release-gate-clearance clears a flag only on --kind verification --result confirmed (got experiment with confirmed).",
    ],
    [
      { result: "refuted" },
      "--source release-gate-clearance clears a flag only on --kind verification --result confirmed (got verification with refuted).",
    ],
    [
      { flag: undefined, environment: undefined },
      "--source release-gate-clearance needs --flag and --environment local, the local proof it clears.",
    ],
    [
      { environment: "managed-example" },
      "--source release-gate-clearance records local proof, so --environment must be local (got managed-example).",
    ],
  ])("refuses %o, naming what it needs", (change, message) => {
    expect(() => parseOutcome({ ...clearance, ...change })).toThrow(
      new IdeaError(message),
    );
  });
});
