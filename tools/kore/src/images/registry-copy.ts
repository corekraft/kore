import {
  featureEnabled,
  registryTailnetForwardFlag,
  trustedSigners,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { loadRegistryCredential } from "./registry-auth.js";
import { withRegistryClient, type RegistryClient } from "./registry-client.js";
import { forwardAddress } from "./registry-name.js";
import { ensureRegistryForward, tailnetForwardApplies } from "./registry.js";
import { loadRegistryCa } from "./registry-tls.js";

const digestPattern = /^sha256:[0-9a-f]{64}$/;
const unknownManifestPattern = /MANIFEST_UNKNOWN|manifest unknown/;
const oidcIssuer = "https://token.actions.githubusercontent.com";
export const attestationTypes = [
  "urn:kore:eval-result:v1",
  "urn:kore:flags-manifest:v1",
  "urn:kore:migration-plan:v1",
] as const;

export interface CopyCandidate {
  source: string;
  repository: string;
  digest: string;
  signer: string;
}

export type CopyVerdict =
  | { deployable: true; copied: boolean }
  | { deployable: false; copied: boolean; failures: string[] };

export async function copyAndVerifyCandidate(
  repository: Repository,
  runner: Runner,
  candidate: CopyCandidate,
): Promise<CopyVerdict> {
  const { environment } = repository;
  if (!digestPattern.test(candidate.digest)) {
    throw new Error(
      `${candidate.digest} is not a sha256 digest; copy the digest the platform workflow recorded, never a tag`,
    );
  }
  if (!trustedSigners(repository).includes(candidate.signer)) {
    throw new Error(
      `candidate signer ${candidate.signer} is not trusted by environment ${environment.name}; its image trust admits only its configured authority`,
    );
  }
  await startForward(repository, runner);
  const failures: string[] = [];
  const copy = await copyOntoForward(repository, runner, candidate, failures);
  if (copy.ok) {
    await verifyOnForward(repository, runner, candidate, failures);
  }
  return failures.length === 0
    ? { deployable: true, copied: copy.copied }
    : { deployable: false, copied: copy.copied, failures };
}

async function startForward(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  const { environment } = repository;
  if (
    !featureEnabled(environment, registryTailnetForwardFlag) ||
    !tailnetForwardApplies(repository)
  ) {
    throw new Error(
      `the registry tailnet forward on ${forwardAddress} does not apply to environment ${environment.name}, so nothing was copied: it runs only with registry-tailnet-forward on and a managed environment whose registry is in-cluster, and that flag turns on only after its live outcome is recorded (harness flag activate)`,
    );
  }
  try {
    await ensureRegistryForward(repository, runner);
  } catch (error) {
    throw new Error(
      `the registry tailnet forward on ${forwardAddress} for context ${environment.kubeContext} could not be brought up, so nothing was copied (${messageOf(error)}); kubectl --context ${environment.kubeContext} --namespace kore-registry get pods shows whether the registry runs, and once it does, rerun the copy, which starts the forward again`,
      { cause: error },
    );
  }
}

async function copyOntoForward(
  repository: Repository,
  runner: Runner,
  candidate: CopyCandidate,
  failures: string[],
): Promise<{ copied: boolean; ok: boolean }> {
  const { environment } = repository;
  if (!featureEnabled(environment, registryTailnetForwardFlag)) {
    throw new Error(
      `registry-tailnet-forward is off in environment ${environment.name}, so nothing was copied to ${forwardAddress}; the flag turned off after the forward started. To fix: turn it on with harness flag activate, then rerun the copy`,
    );
  }
  const credential = await loadRegistryCredential(repository, runner, "push");
  const ca = await loadRegistryCa(repository, runner);
  return await withRegistryClient(
    credential,
    ca,
    async (client) => {
      const env = {
        ...process.env,
        ...client.env,
        SSL_CERT_FILE: client.caFile,
      };
      const target = `${forwardAddress}/${candidate.repository}`;
      const reference = `${target}@${candidate.digest}`;
      const held = await holdsDigest(runner, reference, candidate.digest, env);
      if (!held) {
        const image = await attempt(
          failures,
          `copy ${candidate.digest} from ${candidate.source}`,
          () =>
            runner.run(
              "crane",
              ["copy", `${candidate.source}@${candidate.digest}`, reference],
              { capture: false, env },
            ),
        );
        if (!image) {
          return { copied: false, ok: false };
        }
      }
      const copiedArtifacts = await copyArtifacts(
        runner,
        candidate,
        target,
        env,
        failures,
      );
      return { copied: !held || copiedArtifacts, ok: true };
    },
    forwardAddress,
    { onlyAddress: true },
  );
}

async function verifyOnForward(
  repository: Repository,
  runner: Runner,
  candidate: CopyCandidate,
  failures: string[],
): Promise<void> {
  const reference = `${forwardAddress}/${candidate.repository}@${candidate.digest}`;
  const credential = await loadRegistryCredential(repository, runner, "read");
  const ca = await loadRegistryCa(repository, runner);
  await withRegistryClient(
    credential,
    ca,
    async (client: RegistryClient) => {
      const env = { ...process.env, ...client.env };
      const identity = [
        "--certificate-identity",
        candidate.signer,
        "--certificate-oidc-issuer",
        oidcIssuer,
        "--registry-cacert",
        client.caFile,
      ];
      await attempt(failures, "signature", () =>
        runner.run("cosign", ["verify", ...identity, reference], {
          capture: false,
          env,
        }),
      );
      for (const type of attestationTypes) {
        await attempt(failures, `attestation ${type}`, () =>
          runner.run(
            "cosign",
            ["verify-attestation", "--type", type, ...identity, reference],
            { capture: false, env },
          ),
        );
      }
    },
    forwardAddress,
    { onlyAddress: true },
  );
}

async function holdsDigest(
  runner: Runner,
  reference: string,
  digest: string,
  env: NodeJS.ProcessEnv,
): Promise<boolean> {
  try {
    const { stdout } = await runner.run("crane", ["digest", reference], {
      env,
    });
    return stdout.trim() === digest;
  } catch (error) {
    if (
      error instanceof CommandError &&
      unknownManifestPattern.test(error.result.stderr)
    ) {
      return false;
    }
    throw error;
  }
}

type ArtifactCopy = "copied" | "absent" | "failed";

async function copyArtifacts(
  runner: Runner,
  candidate: CopyCandidate,
  target: string,
  env: NodeJS.ProcessEnv,
  failures: string[],
): Promise<boolean> {
  const tags = artifactTags(candidate.digest);
  const outcomes: ArtifactCopy[] = [];
  for (const tag of tags) {
    outcomes.push(
      await copyArtifact(
        runner,
        { source: candidate.source, target, tag },
        env,
        failures,
      ),
    );
  }
  if (outcomes.every((outcome) => outcome === "absent")) {
    failures.push(
      `none of ${tags.join(", ")} exists at ${candidate.source}, so the image has no signature or attestation to verify on the forward. To fix: check that the image was signed and pushed at ${candidate.source}, then rerun the copy`,
    );
  }
  return outcomes.includes("copied");
}

async function copyArtifact(
  runner: Runner,
  tagged: { source: string; target: string; tag: string },
  env: NodeJS.ProcessEnv,
  failures: string[],
): Promise<ArtifactCopy> {
  try {
    await runner.run(
      "crane",
      [
        "copy",
        `${tagged.source}:${tagged.tag}`,
        `${tagged.target}:${tagged.tag}`,
      ],
      { env },
    );
    return "copied";
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    if (unknownManifestPattern.test(error.result.stderr)) {
      return "absent";
    }
    failures.push(
      `copy ${tagged.tag} from ${tagged.source}: ${error.message}. To fix: check the registry at ${tagged.source} and the forward, then rerun the copy`,
    );
    return "failed";
  }
}

async function attempt(
  failures: string[],
  label: string,
  action: () => Promise<unknown>,
): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    failures.push(`${label}: ${error.message}`);
    return false;
  }
}

function artifactTags(digest: string): string[] {
  const stem = digest.replace("sha256:", "sha256-");
  return [`${stem}.sig`, `${stem}.att`, stem];
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
