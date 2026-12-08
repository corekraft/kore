import type { ReleaseCommit } from "./release-proof.js";
import { ReleaseRefusal } from "./release-refusal.js";

const FEATURE = /^feat(\([^()]*\))?: /;
const BANG = /^[A-Za-z]+(\([^)\n]*\))?!:/m;
const BREAKING = /BREAKING[ -]CHANGE/;
const FORCED = /release-as/i;

const marked = ({ message }: ReleaseCommit): boolean =>
  BANG.test(message) || BREAKING.test(message) || FORCED.test(message);

function bumped(old: string, minorBump: boolean): string {
  const [major = 0, minor = 0, patch = 0] = old.split(".").map(Number);
  return minorBump
    ? `${major}.${minor + 1}.0`
    : `${major}.${minor}.${patch + 1}`;
}

export function proveVersion(
  commits: readonly ReleaseCommit[],
  { old, next }: { readonly old: string; readonly next: string },
  patchForFeature: boolean,
): void {
  const feature = commits.some(({ message }) => FEATURE.test(message));
  const expected = bumped(
    old,
    feature && !(patchForFeature && old.startsWith("0.")),
  );
  const marker = commits.find(marked);
  ReleaseRefusal.unless(
    marker !== undefined || next === expected,
    9,
    `the new version is ${next}; the commits and the config give ${expected}`,
  );
  ReleaseRefusal.unless(
    marker === undefined,
    10,
    `commit ${marker?.sha.slice(0, 7)} has a "!", BREAKING CHANGE or Release-As marker`,
  );
}
