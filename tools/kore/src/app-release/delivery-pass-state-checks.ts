import {
  checkDigestNotRejected,
  type CandidateDigests,
} from "./bump-checklist-digest-not-rejected.js";
import {
  checkFlagsDefaultOff,
  type ManifestFlag,
} from "./bump-checklist-flags-default-off.js";
import { checkRegistryHoldsDigest } from "./bump-checklist-registry-holds-digest.js";
import {
  checkVersionGreater,
  type DeployedRecord,
} from "./bump-checklist-version-greater.js";
import type {
  FlagStatePorts,
  ReleaseFile,
  VerifiedFlagsManifest,
} from "./flag-state-change.js";

export interface StateFacts {
  candidate: CandidateDigests;
  reference: string;
  version: string;
  deployed: DeployedRecord | null;
  rejectedDigests: string[];
  registryHolds: string[];
  flagsManifest: ManifestFlag[];
  releaseFile: ReleaseFile | null;
  verifiedManifests: Record<string, VerifiedFlagsManifest>;
}

export function stateChecks(facts: StateFacts) {
  return {
    "version-greater": () =>
      checkVersionGreater(facts.version, facts.candidate.service, {
        deployedRecord: async () => facts.deployed ?? undefined,
      }),
    "digest-not-rejected": () =>
      checkDigestNotRejected(facts.candidate, {
        rejectedDigests: async () => facts.rejectedDigests,
      }),
    "registry-holds-digest": () =>
      checkRegistryHoldsDigest(facts.reference, {
        holdsDigest: async (reference) =>
          facts.registryHolds.includes(reference),
      }),
    "flags-default-off": () =>
      checkFlagsDefaultOff({ flags: async () => facts.flagsManifest }),
  };
}

export function stateFlagPorts(facts: StateFacts): FlagStatePorts {
  return {
    releaseFile: { read: async () => facts.releaseFile ?? undefined },
    verifiedManifest: {
      read: async (digest) => {
        const manifest = facts.verifiedManifests[digest];
        if (manifest === undefined) {
          throw new Error(
            `the facts file has no verified flags manifest for ${digest}. To fix: add its manifest under "verifiedManifests", keyed by the digest`,
          );
        }
        return manifest;
      },
    },
    parseFlagState: (text, manifest) => {
      let state: { flags: Record<string, boolean> };
      try {
        state = JSON.parse(text) as { flags: Record<string, boolean> };
      } catch (error) {
        throw new Error(
          `the flag state is not JSON (${error instanceof Error ? error.message : String(error)}). To fix: write the flag state as one JSON object with a "flags" key that maps each flag name to a boolean`,
        );
      }
      const declared = new Set(manifest.flags.map((flag) => flag.name));
      const failures = Object.keys(state.flags)
        .filter((name) => !declared.has(name))
        .map(
          (name) =>
            `flag ${name} is not declared in the verified flags manifest of ${manifest.service}`,
        );
      return { state, failures };
    },
  };
}
