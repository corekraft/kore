import { decidedByStatuses, type AdrStatuses } from "../capability/index.js";
import type { Capability, TreeDeps } from "../kb/index.js";
import type { FileSystem } from "../runtime/index.js";

export const ADR_FILE =
  /^docs\/(decisions|domains\/[^/]+\/decisions)\/\d{4}-[^/]*\.md$/;

function acceptedDatesOf(resolved: AdrStatuses): Map<number, Date> {
  const accepted = new Map<number, Date>();
  for (const [number, at] of resolved.dates) {
    if (resolved.statuses.get(number) === "accepted") {
      accepted.set(number, at);
    }
  }
  return accepted;
}

export async function decidedByAdrs(
  documents: { readonly capabilities: readonly Capability[] },
  fs: FileSystem,
  root: string,
  tree: TreeDeps,
): Promise<Map<number, Date>> {
  const resolved = await decidedByStatuses(documents.capabilities, {
    fs,
    root,
    read: (path) => tree.read(path),
  });
  return acceptedDatesOf(resolved);
}
