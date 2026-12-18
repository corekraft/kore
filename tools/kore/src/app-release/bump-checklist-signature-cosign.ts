import { featureEnabled, type Environment } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { SignaturePort } from "./bump-checklist-signature.js";
import { askChecklistTool } from "./bump-checklist-tool.js";

const checklistFlag = "app-delivery-bump-checklist";
const githubOidcIssuer = "https://token.actions.githubusercontent.com";
const noMatchingSubject = /no matching (signatures|attestations)/;

export function cosignSignaturePort(
  environment: Pick<Environment, "features">,
  runner: Runner,
  signer: string,
): SignaturePort {
  if (!featureEnabled(environment, checklistFlag)) {
    throw new Error(
      `${checklistFlag} is off, so the signature-and-attestations check cannot build its cosign port. To fix: turn ${checklistFlag} on in this environment, or leave the checklist uncalled while it is off`,
    );
  }
  const identity = [
    "--certificate-identity",
    signer,
    "--certificate-oidc-issuer",
    githubOidcIssuer,
  ];
  const ask = (args: string[]) =>
    askChecklistTool(environment, runner, "signature-and-attestations", {
      command: "cosign",
      args,
      isNoAnswer: (error) => noMatchingSubject.test(error.result.stderr),
    });
  return {
    async verifySignature(reference) {
      return (await ask(["verify", ...identity, reference])).answered;
    },
    async verifyAttestation(reference, type) {
      return (
        await ask([
          "verify-attestation",
          "--type",
          type,
          ...identity,
          reference,
        ])
      ).answered;
    },
  };
}
