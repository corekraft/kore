import { vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import type { RegistryClient } from "./registry-client.js";
import { forwardAddress } from "./registry-name.js";
import type { CopyCandidate } from "./registry-copy.js";
import { fakeRepository } from "./images-support.js";

export const hex = "ab".repeat(32);
export const digest = `sha256:${hex}`;
export const signer =
  "https://github.com/corekraft/kore/.github/workflows/app-image.yaml@0123456789abcdef0123456789abcdef01234567";
export const oidcIssuer = "https://token.actions.githubusercontent.com";
export const candidate: CopyCandidate = {
  source: "ghcr.io/corekraft/kore/reference",
  repository: "kore/reference",
  digest,
  signer,
};
export const repository = fakeRepository({
  name: "vps",
  provider: "managed",
  kubeContext: "kore-vps",
  registry: { address: "10.43.0.50:5000" },
});
export const credential = {
  username: "kore-push",
  password: "s3cret-Pass_word",
};
export const ca = "ca-pem";
export const destination = `${forwardAddress}/kore/reference`;
export const attestationTypes = [
  "urn:kore:eval-result:v1",
  "urn:kore:flags-manifest:v1",
  "urn:kore:migration-plan:v1",
];
export const signatureTag = `sha256-${hex}.sig`;
export const attestationTag = `sha256-${hex}.att`;
export const verifyIdentity = [
  "--certificate-identity",
  signer,
  "--certificate-oidc-issuer",
  oidcIssuer,
  "--registry-cacert",
  "/home/agent/.kore/ca.crt",
];

export type Reject = (
  command: string,
  args: readonly string[],
) => string | Error | undefined;

export function runnerFor(
  options: {
    present?: boolean;
    tags?: string[];
    lookupError?: string;
    reject?: Reject;
  } = {},
) {
  const run = vi.fn<Runner["run"]>(async (command, args) => {
    if (command === "crane" && args[0] === "digest") {
      if (options.present !== true || options.lookupError !== undefined) {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: options.lookupError ?? "MANIFEST_UNKNOWN",
          code: 1,
        });
      }
      return { stdout: `${digest}\n`, stderr: "", code: 0 };
    }
    if (command === "crane" && args[0] === "ls") {
      const tags = options.tags ?? [signatureTag, attestationTag];
      return { stdout: `${tags.join("\n")}\n`, stderr: "", code: 0 };
    }
    const reply = options.reject?.(command, args);
    if (reply instanceof Error) {
      throw reply;
    }
    if (reply !== undefined) {
      throw new CommandError(command, args, {
        stdout: "",
        stderr: reply,
        code: 1,
      });
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  return { runner: { run } satisfies Runner, run };
}

export function calls(run: ReturnType<typeof runnerFor>["run"]): string[] {
  return run.mock.calls.map(([command, args]) => [command, ...args].join(" "));
}

export const client = {
  address: forwardAddress,
  env: { DOCKER_CONFIG: "/home/agent/.kore/config" },
  caFile: "/home/agent/.kore/ca.crt",
  authorization: "",
  head: async () => {
    throw new Error("unused");
  },
} satisfies RegistryClient;
