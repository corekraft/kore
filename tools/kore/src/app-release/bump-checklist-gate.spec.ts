import { expect, test } from "vitest";
import { PREDICATE_TYPES } from "../delivery/index.js";
import { gateBumpChecklist } from "./bump-checklist-gate.js";
import type { BumpFacts } from "./bump-checklist.js";

const digest = `sha256:${"a".repeat(64)}`;

const facts: BumpFacts = {
  changes: [
    { file: "app-one.release.json", path: "spec.components.bff.digest" },
  ],
  recordRepository: "corekraft/app-one",
  rejectedDigests: [],
  trustedSigners: ["kore-platform"],
  deployedVersion: "1.2.2+def5678",
  candidate: {
    version: "1.2.3+abc1234",
    digest,
    signer: "kore-platform",
    repository: "corekraft/app-one",
    signatureVerified: true,
    attestations: Object.values(PREDICATE_TYPES).map((predicateType) => ({
      predicateType,
      verified: true,
    })),
    safetyPattern: "feature-flagged",
    flags: [],
    inVpsRegistry: true,
  },
};

test("gateBumpChecklist returns no report while app-delivery-bump-checklist is off", () => {
  expect(
    gateBumpChecklist(
      { features: { "app-delivery-bump-checklist": false } },
      facts,
    ),
  ).toBeUndefined();
});

test("gateBumpChecklist returns no report when the flag is not set in the environment", () => {
  expect(gateBumpChecklist({}, facts)).toBeUndefined();
});

test("gateBumpChecklist runs the checklist and passes a clean candidate while app-delivery-bump-checklist is on", () => {
  expect(
    gateBumpChecklist(
      { features: { "app-delivery-bump-checklist": true } },
      facts,
    ),
  ).toEqual({ verdict: "pass", failures: [] });
});
