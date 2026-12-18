import { featureEnabled, type Environment } from "../config/index.js";
import type { RejectedListPort } from "./bump-checklist-digest-not-rejected.js";
import { revertWatchFlag } from "./revert-watch-flag.js";

export interface RevertCandidate {
  service: string;
  digest: string;
}

export interface RanOnVpsPort {
  ranOnVpsDigests(service: string): Promise<string[]>;
}

export interface VerifiedDigestPort {
  verifiedDigests(service: string): Promise<string[]>;
}

export interface RevertTargetPorts {
  ranOnVps: RanOnVpsPort;
  verified: VerifiedDigestPort;
  rejected: RejectedListPort;
}

export type RevertTargetResult =
  | { item: "revert-target"; verdict: "pass" }
  | {
      item: "revert-target";
      verdict: "fail";
      pullRequest: "open";
      reason: string;
    };

type DigestRead =
  { ok: true; digests: string[] } | { ok: false; error: string };

async function readDigests(read: () => Promise<string[]>): Promise<DigestRead> {
  try {
    return { ok: true, digests: await read() };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function refused(reason: string): RevertTargetResult {
  return {
    item: "revert-target",
    verdict: "fail",
    pullRequest: "open",
    reason,
  };
}

function unreadable(
  candidate: RevertCandidate,
  what: string,
  error: string,
): RevertTargetResult {
  return refused(
    `the revert target check could not read ${what} for ${candidate.service} to check ${candidate.digest}: ${error}. To fix: make the read of ${what} work for ${candidate.service}, then run the revert again.`,
  );
}

export async function checkRevertTarget(
  environment: Pick<Environment, "features">,
  candidate: RevertCandidate,
  ports: RevertTargetPorts,
): Promise<RevertTargetResult> {
  const { service, digest } = candidate;

  if (!featureEnabled(environment, revertWatchFlag)) {
    return refused(
      `the revert target check refused digest ${digest} of ${service}, because the flag ${revertWatchFlag} is off. To fix: ${revertWatchFlag} must be on in this environment, which only harness flag activate sets after a recorded live-run outcome.`,
    );
  }

  const ran = await readDigests(() => ports.ranOnVps.ranOnVpsDigests(service));
  if (!ran.ok) {
    return unreadable(candidate, "the digests that ran on vps", ran.error);
  }
  if (!ran.digests.includes(digest)) {
    return refused(
      `the digest ${digest} of ${service} never deployed to vps, so a revert cannot return ${service} to it. To fix: revert to a digest that already ran on vps, or publish ${service} again from a new commit and let it run on vps first.`,
    );
  }

  const verified = await readDigests(() =>
    ports.verified.verifiedDigests(service),
  );
  if (!verified.ok) {
    return unreadable(candidate, "the digests verified", verified.error);
  }
  if (!verified.digests.includes(digest)) {
    return refused(
      `the digest ${digest} of ${service} was not verified by the platform, so a revert cannot return ${service} to it. To fix: revert to a digest the platform verified, or have the platform verify ${digest} first.`,
    );
  }

  const rejected = await readDigests(() =>
    ports.rejected.rejectedDigests(service),
  );
  if (!rejected.ok) {
    return unreadable(candidate, "the rejected list", rejected.error);
  }
  if (rejected.digests.includes(digest)) {
    return refused(
      `the digest ${digest} of ${service} is rejected, so a revert cannot return ${service} to it. To fix: revert to a digest that ran on vps, was verified and is not rejected, or publish ${service} again from a new commit, which gets a new digest.`,
    );
  }

  return { item: "revert-target", verdict: "pass" };
}
