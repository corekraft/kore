import type { Environment } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { SignaturePort } from "./bump-checklist-signature.js";
import { askChecklistTool } from "./bump-checklist-tool.js";

const githubOidcIssuer = "https://token.actions.githubusercontent.com";
const noMatchingSubject = /no matching (signatures|attestations)/;

export function cosignSignaturePort(
  environment: Pick<Environment, "features">,
  runner: Runner,
  signer: string,
): SignaturePort {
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
