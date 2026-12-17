import { failed, passed, type ItemResult } from "./bump-checklist-result.js";

export interface DeployedRecord {
  digest?: string;
  version?: string;
}

export interface DeployedVersionPort {
  deployedRecord(service: string): Promise<DeployedRecord | undefined>;
}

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

export async function checkVersionGreater(
  candidate: string,
  service: string,
  main: DeployedVersionPort,
): Promise<ItemResult> {
  const next = parse(candidate);
  if (next === undefined) {
    return failed(
      "version-greater",
      `the version ${candidate} is not in the form vX.Y.Z, so the candidate cannot be compared with the deployed version. To fix: tag the release as vX.Y.Z, for example v1.2.3`,
    );
  }
  const record = await main.deployedRecord(service);
  if (record === undefined || record.digest === undefined) {
    return passed("version-greater");
  }
  if (record.version === undefined) {
    return failed(
      "version-greater",
      `the record of ${service} on main has a digest but no version, so the candidate ${candidate} cannot be compared with what is deployed. To fix: set spec.version in the release file of ${service} on main to the version it deploys, as vX.Y.Z`,
    );
  }
  const current = parse(record.version);
  if (current === undefined) {
    return failed(
      "version-greater",
      `the version ${record.version} of ${service} on main is not in the form vX.Y.Z, so the candidate ${candidate} cannot be compared with it. To fix: set spec.version in the release file of ${service} on main to vX.Y.Z`,
    );
  }
  const gap = difference(next, current);
  if (gap > 0) {
    return passed("version-greater");
  }
  const relation = gap === 0 ? "equal to" : "lower than";
  return failed(
    "version-greater",
    `the candidate version ${candidate} is ${relation} the deployed version ${record.version} of ${service}. To fix: tag the release with a version greater than ${record.version}`,
  );
}
