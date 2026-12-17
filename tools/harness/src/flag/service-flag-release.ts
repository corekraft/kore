import type { ManifestEntry } from "./manifest.js";

export function serviceFlagKeysToRemove(
  entries: readonly Pick<ManifestEntry, "name" | "source">[],
  stateKeys: readonly string[],
): string[] {
  const listed = new Set(stateKeys);
  return entries
    .filter((entry) => entry.source === "service" && listed.has(entry.name))
    .map((entry) => entry.name);
}
