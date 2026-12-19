import { failed, passed, type ItemResult } from "./bump-checklist-result.js";

export interface RejectedListPort {
  rejectedDigests(service: string): Promise<string[]>;
}

export interface CandidateDigests {
  service: string;
  digests: string[];
}

export async function checkDigestNotRejected(
  candidate: CandidateDigests,
  rejected: RejectedListPort,
): Promise<ItemResult> {
  const listed = new Set(await rejected.rejectedDigests(candidate.service));
  const found = candidate.digests.find((digest) => listed.has(digest));
  if (found === undefined) {
    return passed("digest-not-rejected");
  }
  return failed(
    "digest-not-rejected",
    `the candidate digest ${found} is on the rejected list of ${candidate.service}, so it is never bumped again. To fix: publish the service again from a new commit, which gets a new digest`,
  );
}
