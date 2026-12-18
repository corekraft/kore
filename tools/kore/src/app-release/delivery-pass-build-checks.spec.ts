import { beforeEach, describe, expect, test, vi } from "vitest";
import { checkSignatureAndAttestations } from "./bump-checklist-signature.js";
import { checkSignerTrusted } from "./bump-checklist-signer-trusted.js";
import type { ItemResult } from "./bump-checklist-result.js";
import { buildChecks, type BuildFacts } from "./delivery-pass-build-checks.js";

vi.mock("./bump-checklist-attested-repository.js", () => ({
  checkAttestedRepository: vi.fn(),
}));
vi.mock("./bump-checklist-diff-scope.js", () => ({
  checkDiffScope: vi.fn(),
}));
vi.mock("./bump-checklist-safety-pattern.js", () => ({
  checkSafetyPattern: vi.fn(),
}));
vi.mock("./bump-checklist-signature.js", () => ({
  checkSignatureAndAttestations: vi.fn(),
}));
vi.mock("./bump-checklist-signer-trusted.js", () => ({
  checkSignerTrusted: vi.fn(),
}));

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

const signerPass: ItemResult = { item: "signer-trusted", verdict: "pass" };
const signerRefusal: ItemResult = {
  item: "signer-trusted",
  verdict: "fail",
  pullRequest: "open",
  reason: "the signer is not trusted",
};
const signaturePass: ItemResult = {
  item: "signature-and-attestations",
  verdict: "pass",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("buildChecks gives each check the facts of one build", () => {
  test("passes the signer and the trust list to the signer check", () => {
    vi.mocked(checkSignerTrusted).mockReturnValue(signerPass);
    const checks = buildChecks(facts);
    expect(checks["signer-trusted"]()).toEqual(signerPass);
    expect(checkSignerTrusted).toHaveBeenCalledWith(signer, [signer]);
  });

  test("returns the refusal of the signer check for a signer not on the trust list", () => {
    vi.mocked(checkSignerTrusted).mockReturnValue(signerRefusal);
    const checks = buildChecks({ ...facts, trustList: [] });
    expect(checks["signer-trusted"]()).toEqual(signerRefusal);
    expect(checkSignerTrusted).toHaveBeenCalledWith(signer, []);
  });

  test("returns the verdict of the signature check for the build's reference", async () => {
    vi.mocked(checkSignatureAndAttestations).mockResolvedValue(signaturePass);
    const checks = buildChecks(facts);
    expect(await checks["signature-and-attestations"]()).toEqual(signaturePass);
    expect(checkSignatureAndAttestations).toHaveBeenCalledWith(
      facts.reference,
      expect.any(Object),
    );
  });

  test("answers the signature ports from the build's signature facts", async () => {
    vi.mocked(checkSignatureAndAttestations).mockResolvedValue(signaturePass);
    await buildChecks(facts)["signature-and-attestations"]();
    const signatures = vi.mocked(checkSignatureAndAttestations).mock
      .calls[0]?.[1];
    expect(await signatures?.verifySignature(facts.reference)).toBe(true);
    expect(
      await signatures?.verifyAttestation(
        facts.reference,
        "urn:kore:flags-manifest:v1",
      ),
    ).toBe(true);
    expect(
      await signatures?.verifyAttestation(
        facts.reference,
        "urn:kore:unknown:v1",
      ),
    ).toBe(false);
  });
});
