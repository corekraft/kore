import { describe, expect, test } from "vitest";
import {
  stateChecks,
  stateFlagPorts,
  type StateFacts,
} from "./delivery-pass-state-checks.js";

const digest = `sha256:${"c".repeat(64)}`;
const reference = `ghcr.io/corekraft/reference/frontend@${digest}`;

const facts: StateFacts = {
  candidate: { service: "reference", digests: [digest] },
  reference,
  version: "v1.2.3",
  deployed: null,
  rejectedDigests: [],
  registryHolds: [reference],
  flagsManifest: [],
  releaseFile: null,
  verifiedManifests: {},
};

describe("the flag state parser refuses text it cannot read, and says how to fix it", () => {
  test("refuses flag state text that is not JSON, naming the fix", () => {
    const ports = stateFlagPorts(facts);
    expect(() =>
      ports.parseFlagState("{", { service: "reference", flags: [] }),
    ).toThrow("the flag state is not JSON");
  });

  test("refuses flag state with no flags object, and says how to write it", () => {
    const ports = stateFlagPorts(facts);
    expect(() =>
      ports.parseFlagState("{}", { service: "reference", flags: [] }),
    ).toThrow('the flag state has no "flags" object');
  });
});

describe("the state checks read the rejected list and the registry", () => {
  test("refuses a candidate digest that the rejected list names", async () => {
    const checks = stateChecks({ ...facts, rejectedDigests: [digest] });
    expect(await checks["digest-not-rejected"]()).toMatchObject({
      item: "digest-not-rejected",
      verdict: "fail",
    });
  });

  test("refuses a candidate the registry does not hold", async () => {
    const checks = stateChecks({ ...facts, registryHolds: [] });
    expect(await checks["registry-holds-digest"]()).toMatchObject({
      item: "registry-holds-digest",
      verdict: "fail",
    });
  });
});
