// The decided-by ADRs the flow ladder reads: each listed ADR's status and accept date through the capability domain's resolver, the accepted ones' dates the ladder counts toward decided, and the problems naming a number that is no single ADR (ADR 0193, #2414). Read-only; the tree supplies each ADR's text.
import { decidedByStatuses, type AdrStatuses } from "../capability/index.js";
import type { Capability, Finding, TreeDeps } from "../kb/index.js";
import type { FileSystem } from "../runtime/index.js";

/** The ADR files, at the root or in a domain folder: the files whose front matter the decided-by ADRs are read from. */
export const ADR_FILE =
  /^docs\/(decisions|domains\/[^/]+\/decisions)\/\d{4}-[^/]*\.md$/;

/** The accept date of each accepted ADR a capability lists, by number, and the problems the lookup names. */
export interface DecidedByAdrs {
  adrs: Map<number, Date>;
  problems: Finding[];
}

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

/** Resolves each decided-by number of the documents' capabilities through the ADR lookup, reading each ADR's text from the tree. */
export async function decidedByAdrs(
  documents: { readonly capabilities: readonly Capability[] },
  fs: FileSystem,
  root: string,
  tree: TreeDeps,
): Promise<DecidedByAdrs> {
  const resolved = await decidedByStatuses(documents.capabilities, {
    fs,
    root,
    read: (path) => tree.read(path),
  });
  return { adrs: acceptedDatesOf(resolved), problems: resolved.problems };
}
