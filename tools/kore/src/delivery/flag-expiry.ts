import type { FlagDeclaration } from "./flags-manifest.js";

export function expiredFlags(
  flags: FlagDeclaration[],
  today: string,
): string[] {
  return flags
    .filter((flag) => isExpired(flag, today))
    .map((flag) => flag.name);
}

export function expiryWarnings(
  flags: FlagDeclaration[],
  today: string,
): string[] {
  return flags
    .filter((flag) => isExpired(flag, today))
    .map(
      (flag) =>
        `flag ${flag.name} expired on ${flag.expiry}; retire it or extend its expiry`,
    );
}

function isExpired(flag: FlagDeclaration, today: string): boolean {
  return flag.expiry < today;
}
