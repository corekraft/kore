import { describe, expect, test } from "vitest";
import { buildChecks, type BuildFacts } from "./delivery-pass-build-checks.js";

const signer =
  "https://github.com/corekraft/reference/.github/workflows/release.yml@refs/tags/v1.2.3";

const facts: BuildFacts = {
  changedValues: [
    {
      file: "infra/environments/nonprod/services/reference.release.json",
      path: "spec.components.frontend.digest",
    },
  ],
  reference: `ghcr.io/corekraft/reference/frontend@sha256:${"c".repeat(64)}`,
  signer,
  trustList: [signer],
  signature: {
    verified: true,
    attestations: [
      "urn:kore:eval-result:v1",
      "urn:kore:flags-manifest:v1",
      "urn:kore:migration-plan:v1",
    ],
  },
  attestedRepository: "corekraft/reference",
  recordRepository: "corekraft/reference",
  safetyPattern: "feature-flagged",
};

describe("the build checks refuse a build the platform did not sign", () => {
  test("passes a build that the trust list signs, with its three attestations", async () => {
    const checks = buildChecks(facts);
    expect(await checks["signature-and-attestations"]()).toMatchObject({
      verdict: "pass",
    });
    expect(await checks["signer-trusted"]()).toMatchObject({ verdict: "pass" });
  });

  test("refuses a build whose signer is not on the trust list", async () => {
    const checks = buildChecks({ ...facts, trustList: [] });
    expect(await checks["signer-trusted"]()).toMatchObject({
      item: "signer-trusted",
      verdict: "fail",
    });
  });
});
