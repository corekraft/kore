// The ADR lookup behind the vision check: status and replacement by ADR number, matching tracked ADR files by number in either decision folder.
// Docs: infra/plans/4-knowledge.md#step-3-knowledge-health-check

import { ADR } from "./adr-pattern.js";
import { frontmatter } from "./markdown.js";
import type { AdrLookup } from "./vision-check.js";

/**
 * A lookup from a four-digit ADR number to its frontmatter status, read from the tracked files. The vision check is synchronous,
 * so it matches the tracked files by number rather than awaiting the adr lookup; it reads no path that a folder name builds.
 */
export function adrLookup(
  files: readonly string[],
  read: (path: string) => string | null,
): AdrLookup {
  return (number) => {
    const file = files.find(
      (name) =>
        ADR.test(name) &&
        name.slice(name.lastIndexOf("/") + 1).startsWith(`${number}-`),
    );
    const keys = file ? frontmatter(file, read(file) ?? "")?.keys : null;
    const status = keys?.get("status")?.value;
    if (!keys || status === undefined) {
      return null;
    }
    const replacement = keys.get("superseded-by")?.value;
    return {
      status,
      supersededBy: replacement && /(\d{4})-/.exec(replacement)?.[1],
    };
  };
}
