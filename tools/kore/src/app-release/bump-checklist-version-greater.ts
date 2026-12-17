import { failed, passed, type ItemResult } from "./bump-checklist-result.js";

type Version = [major: number, minor: number, patch: number];

const versionPattern = /^v(\d+)\.(\d+)\.(\d+)$/;

function parse(version: string): Version | undefined {
  const match = versionPattern.exec(version);
  if (match === null) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function difference(next: Version, current: Version): number {
  const [nextMajor, nextMinor, nextPatch] = next;
  const [currentMajor, currentMinor, currentPatch] = current;
  if (nextMajor !== currentMajor) {
    return nextMajor - currentMajor;
  }
  if (nextMinor !== currentMinor) {
    return nextMinor - currentMinor;
  }
  return nextPatch - currentPatch;
}

export function checkVersionGreater(
  candidate: string,
  deployed: string,
): ItemResult {
  const next = parse(candidate);
  const current = parse(deployed);
  if (next === undefined || current === undefined) {
    const malformed = next === undefined ? candidate : deployed;
    return failed(
      "version-greater",
      `the version ${malformed} is not in the form vX.Y.Z, so the candidate cannot be compared with the deployed version. To fix: tag the release as vX.Y.Z, for example v1.2.3`,
    );
  }
  const gap = difference(next, current);
  if (gap > 0) {
    return passed("version-greater");
  }
  const relation = gap === 0 ? "equal to" : "lower than";
  return failed(
    "version-greater",
    `the candidate version ${candidate} is ${relation} the deployed version ${deployed}. To fix: tag the release with a version greater than ${deployed}`,
  );
}
