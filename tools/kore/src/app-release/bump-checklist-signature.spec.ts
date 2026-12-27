import { expect, test, vi } from "vitest";
import {
  checkSignatureAndAttestations,
  signatureAttestationTypes,
  signatureChecksOn,
  type SignaturePort,
} from "./bump-checklist-signature.js";

const reference = `ghcr.io/corekraft/leads/frontend@sha256:${"a".repeat(64)}`;

function signatureOf(options: {
  signed?: boolean;
  failingTypes?: readonly string[];
}) {
  return {
    verifySignature: vi.fn(async () => options.signed ?? true),
    verifyAttestation: vi.fn(
      async (_image: string, type: string) =>
        !(options.failingTypes ?? []).includes(type),
    ),
  } satisfies SignaturePort & Record<string, unknown>;
}

test("signature-and-attestations passes when the signature and all three attestations verify for the digest", async () => {
  const port = signatureOf({});
  expect(await checkSignatureAndAttestations(reference, port)).toEqual({
    item: "signature-and-attestations",
    verdict: "pass",
  });
  expect(port.verifySignature).toHaveBeenCalledWith(reference);
  expect(port.verifyAttestation).toHaveBeenCalledTimes(
    signatureAttestationTypes.length,
  );
});

test("signature-and-attestations keeps the pull request open and names the item when the signature does not verify, and checks no attestation", async () => {
  const port = signatureOf({ signed: false });
  expect(await checkSignatureAndAttestations(reference, port)).toMatchObject({
    item: "signature-and-attestations",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining(reference),
  });
  expect(port.verifyAttestation).not.toHaveBeenCalled();
});

test("signature-and-attestations keeps the pull request open and names each attestation type that does not verify", async () => {
  const failing = "urn:kore:migration-plan:v1";
  expect(
    await checkSignatureAndAttestations(
      reference,
      signatureOf({ failingTypes: [failing] }),
    ),
  ).toMatchObject({
    item: "signature-and-attestations",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining(failing),
  });
});

test("signatureChecksOn is true only while app-delivery-bump-checklist is on, so the signature checks run only behind the flag", () => {
  expect(
    signatureChecksOn({ features: { "app-delivery-bump-checklist": true } }),
  ).toBe(true);
  expect(
    signatureChecksOn({ features: { "app-delivery-bump-checklist": false } }),
  ).toBe(false);
  expect(signatureChecksOn({})).toBe(false);
});
