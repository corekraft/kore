import { localSigner, trustedSigners } from "./image-trust.js";
import type { Repository } from "./types.js";

function overlayAppSubjects(repository: Repository): string[] {
  const trust = repository.imageTrustValues?.["trust"] as
    Record<string, unknown> | undefined;
  if (trust?.["type"] !== "keyless" || !Array.isArray(trust["appSubjects"])) {
    return [];
  }
  return trust["appSubjects"].filter(
    (subject): subject is string =>
      typeof subject === "string" && subject.trim() !== "",
  );
}

export function releaseVerifySubjects(repository: Repository): string[] {
  const subjects = trustedSigners(repository);
  if (subjects.length === 1 && subjects[0] === localSigner) {
    throw new Error(
      `images verify-release needs keyless trust.subjects, and the environment ${repository.environment.name} trusts a key (${localSigner}), which names no workflow subject. To fix: run it with --environment <name> for an environment whose kore-image-policy values set trust.type keyless with trust.subjects, such as kore-nonprod or kore-prod`,
    );
  }
  return [...subjects, ...overlayAppSubjects(repository)];
}
