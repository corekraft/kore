// The decided-by ADRs the flow ladder reads: the accept date of each accepted ADR a capability lists, through the capability domain's resolver (ADR 0193, #2414). Read-only; the tree supplies each ADR's text. A listed number that names no single ADR counts for nothing here; kb-check reports it, so the ladder keeps the capability (ADR 0193).
import { decidedByStatuses, type AdrStatuses } from "../capability/index.js";
import type { Capability, TreeDeps } from "../kb/index.js";
import type { FileSystem } from "../runtime/index.js";

/** The ADR files, at the root or in a domain folder: the files whose front matter the decided-by ADRs are read from. */
export const ADR_FILE =
  /^docs\/(decisions|domains\/[^/]+\/decisions)\/\d{4}-[^/]*\.md$/;

/** The accept date of each accepted ADR: the dates of the ADRs whose status is accepted and whose date reads as a day. */
function acceptedDatesOf(resolved: AdrStatuses): Map<number, Date> {
  const accepted = new Map<number, Date>();
  for (const [number, at] of resolved.dates) {
    if (resolved.statuses.get(number) === "accepted") {
      accepted.set(number, at);
    }
  }
  return accepted;
}

/** Resolves each decided-by number of the documents' capabilities through the ADR lookup, reading each ADR's text from the tree, and returns the accept date of each accepted one. */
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
