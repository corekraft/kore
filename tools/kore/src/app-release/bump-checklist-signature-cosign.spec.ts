import { expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { cosignSignaturePort } from "./bump-checklist-signature-cosign.js";
import { signatureAttestationTypes } from "./bump-checklist-signature.js";

const on = { features: { "app-delivery-bump-checklist": true } };
const off = { features: { "app-delivery-bump-checklist": false } };
const signer =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@refs/heads/main";
const issuer = "https://token.actions.githubusercontent.com";
const digest = `sha256:${"a".repeat(64)}`;
const reference = `vps.registry.example/checkout@${digest}`;

function runnerReplying() {
  return {
    run: vi.fn(async () => ({ stdout: "", stderr: "", code: 0 })),
  } satisfies Runner & Record<string, unknown>;
}

function runnerFailing(error: Error) {
  return {
    run: vi.fn(async () => {
      throw error;
    }),
  } satisfies Runner & Record<string, unknown>;
}

function cosignExit(stderr: string) {
  return new CommandError("cosign", ["verify"], {
    stdout: "",
    stderr,
    code: 1,
  });
}

test("verifies the signature by running cosign verify with the signer and issuer, and the digest reference", async () => {
  const runner = runnerReplying();
  expect(
    await cosignSignaturePort(on, runner, signer).verifySignature(reference),
  ).toBe(true);
  expect(runner.run).toHaveBeenCalledWith("cosign", [
    "verify",
    "--certificate-identity",
    signer,
    "--certificate-oidc-issuer",
    issuer,
    reference,
  ]);
});

test("reports a signature that does not verify when cosign exits non-zero", async () => {
  const runner = runnerFailing(cosignExit("no matching signatures"));
  expect(
    await cosignSignaturePort(on, runner, signer).verifySignature(reference),
  ).toBe(false);
});

test("refuses with an error naming the signature-and-attestations item when cosign exits non-zero for a reason other than a missing signature", async () => {
  const runner = runnerFailing(
    cosignExit("unauthorized: authentication required"),
  );
  await expect(
    cosignSignaturePort(on, runner, signer).verifySignature(reference),
  ).rejects.toThrow(/signature-and-attestations.*cosign.*unauthorized/);
});

test("refuses with an error naming the item when cosign exits non-zero for an attestation for a reason other than a missing attestation", async () => {
  const runner = runnerFailing(cosignExit("Rekor: connection refused"));
  await expect(
    cosignSignaturePort(on, runner, signer).verifyAttestation(
      reference,
      "urn:kore:migration-plan:v1",
    ),
  ).rejects.toThrow(/signature-and-attestations.*cosign.*Rekor/);
});

test("verifies each attestation type by running cosign verify-attestation with that type", async () => {
  const runner = runnerReplying();
  const port = cosignSignaturePort(on, runner, signer);
  for (const type of signatureAttestationTypes) {
    expect(await port.verifyAttestation(reference, type)).toBe(true);
    expect(runner.run).toHaveBeenCalledWith("cosign", [
      "verify-attestation",
      "--type",
      type,
      "--certificate-identity",
      signer,
      "--certificate-oidc-issuer",
      issuer,
      reference,
    ]);
  }
});

test("reports an attestation that does not verify when cosign exits non-zero for its type", async () => {
  const runner = runnerFailing(cosignExit("no matching attestations"));
  expect(
    await cosignSignaturePort(on, runner, signer).verifyAttestation(
      reference,
      "urn:kore:migration-plan:v1",
    ),
  ).toBe(false);
});

test("refuses with an error naming the signature-and-attestations item when cosign cannot run", async () => {
  const runner = runnerFailing(new Error("spawn cosign ENOENT"));
  await expect(
    cosignSignaturePort(on, runner, signer).verifySignature(reference),
  ).rejects.toThrow(/signature-and-attestations.*cosign.*ENOENT/);
});

test("refuses to build the port with an error naming app-delivery-bump-checklist and the item while that flag is off", () => {
  const runner = runnerReplying();
  expect(() => cosignSignaturePort(off, runner, signer)).toThrow(
    /app-delivery-bump-checklist.*signature-and-attestations/,
  );
  expect(runner.run).not.toHaveBeenCalled();
});

test("passes a digest reference that carries shell characters as one argument, and runs cosign with no shell", async () => {
  const hostile = `${reference}; touch /tmp/owned`;
  const runner = runnerReplying();
  await cosignSignaturePort(on, runner, signer).verifySignature(hostile);
  expect(runner.run).toHaveBeenCalledTimes(1);
  expect(runner.run).toHaveBeenCalledWith("cosign", [
    "verify",
    "--certificate-identity",
    signer,
    "--certificate-oidc-issuer",
    issuer,
    hostile,
  ]);
});
