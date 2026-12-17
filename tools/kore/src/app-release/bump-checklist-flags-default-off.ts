import { failed, passed, type ItemResult } from "./bump-checklist-result.js";

export interface ManifestFlag {
  name: string;
  default: boolean;
}

export interface FlagsManifestPort {
  flags(): Promise<ManifestFlag[]>;
}

export async function checkFlagsDefaultOff(
  manifest: FlagsManifestPort,
): Promise<ItemResult> {
  const on = (await manifest.flags())
    .filter((flag) => flag.default)
    .map((flag) => flag.name);
  if (on.length === 0) {
    return passed("flags-default-off");
  }
  return failed(
    "flags-default-off",
    `the attested flags manifest turns on ${on.join(", ")} by default; a bump may introduce a flag only when it is default off. To fix: set default to false for each named flag, and publish the service again`,
  );
}
