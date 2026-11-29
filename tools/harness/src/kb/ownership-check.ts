// The ownership check: a tracked file two charters own is an error; a file no charter owns, and a code domain whose files two charters own, are audit warnings (ADR 0193). It compares charters only with each other, so it never blocks a code change.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { matchesGlob } from "node:path";
import type { DomainCheck } from "./domain-checks.js";
import type { Charter } from "./domain-documents.js";
import type { Finding } from "./markdown.js";

/** A code domain: the folder of one area inside one tool, tools/<tool>/src/<domain>/. A path outside such a folder is in none. */
const CODE_DOMAIN = /^(tools\/[^/]+\/src\/[^/]+)\/.+$/;

const FIX_OVERLAP =
  "keep the file in one charter's owns: and remove the glob that claims it from the other";
// Short: one line per unowned file, and the repository has thousands of them.
const FIX_UNOWNED = "add a glob for it to a charter's owns:";
const FIX_STRADDLE =
  "split the code domain, or adjust the owns: globs so one charter owns all of it";

/** The charters whose owns: globs match a path, in the order the charters were read. */
function ownersOf(path: string, charters: readonly Charter[]): Charter[] {
  return charters.filter((charter) =>
    charter.owns.some((glob) => matchesGlob(path, glob)),
  );
}

/** Charter files as a list: `a`, `a and b`, or `a, b and c`. */
function listed(files: readonly string[]): string {
  const last = files[files.length - 1] ?? "";
  return files.length < 2
    ? last
    : `${files.slice(0, -1).join(", ")} and ${last}`;
}

/** Every tracked file's owners, reported as one error when two charters own it, and as one warning when none does. */
export const ownershipCheck: DomainCheck = ({ documents, files }) => {
  const findings: Finding[] = [];
  const warnings: Finding[] = [];
  const straddles = new Map<string, Charter[]>();
  for (const file of files) {
    const owners = ownersOf(file, documents.charters);
    if (owners.length === 0) {
      warnings.push({
        file,
        line: 1,
        message: `${file} is owned by no charter`,
        fix: FIX_UNOWNED,
      });
      continue;
    }
    if (owners.length > 1) {
      findings.push({
        file,
        line: 1,
        message: `${file} is owned by more than one charter: ${listed(owners.map((owner) => owner.file))}`,
        fix: FIX_OVERLAP,
      });
    }
    const domain = CODE_DOMAIN.exec(file)?.[1];
    if (domain !== undefined) {
      const seen = straddles.get(domain) ?? [];
      straddles.set(domain, [
        ...seen,
        ...owners.filter((owner) => !seen.includes(owner)),
      ]);
    }
  }
  for (const [domain, owners] of straddles) {
    if (owners.length > 1) {
      warnings.push({
        file: domain,
        line: 1,
        message: `code domain ${domain} has files owned by more than one charter: ${listed(owners.map((owner) => owner.file))}`,
        fix: FIX_STRADDLE,
      });
    }
  }
  return { findings, warnings };
};
