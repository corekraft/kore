// The ownership check: a tracked file two charters own is an error; the files no charter owns are one summary warning per run, with a line each for --list-unowned; a code domain whose files two charters own is a warning of its own (ADR 0193). It compares charters only with each other, so it never blocks a code change.
// ADR: 0193

import { matchesGlob } from "node:path";
import type { DomainCheck, DomainReport } from "./domain-checks.js";
import type { Charter } from "./domain-documents.js";
import type { Finding } from "./markdown.js";

/** A code domain: the folder of one area inside one tool, tools/<tool>/src/<domain>/. A path outside such a folder is in none. */
const CODE_DOMAIN = /^(tools\/[^/]+\/src\/[^/]+)\/.+$/;

/** The most example paths the summary names; every unowned file still has its own detail line. */
const EXAMPLES = 20;

const FIX_OVERLAP =
  "keep the file in one charter's owns: and remove the glob that claims it from the other";
const FIX_SUMMARY =
  "add a glob for each to a charter's owns: (harness hook kb-check --list-unowned names every file)";
// Short: one line per unowned file, and the repository has thousands of them.
const FIX_UNOWNED = "add a glob for it to a charter's owns:";
const FIX_STRADDLE =
  "split the code domain, or adjust the owns: globs so one charter owns all of it";

/** A glob's text before its first pattern character: no path outside it can match. */
function literalPrefix(glob: string): string {
  const at = glob.search(/[*?[\]{}()!+@\\]/);
  return at === -1 ? glob : glob.slice(0, at);
}

/**
 * The charters whose owns: globs match a path, in the order the charters were read. A path outside a glob's
 * literal prefix skips matchesGlob, which compiles the glob on every call: over every tracked file that took minutes.
 */
function ownersOf(path: string, charters: readonly Charter[]): Charter[] {
  return charters.filter((charter) =>
    charter.owns.some(
      (glob) => path.startsWith(literalPrefix(glob)) && matchesGlob(path, glob),
    ),
  );
}

/** Charter files as a list: `a`, `a and b`, or `a, b and c`. */
function listed(files: readonly string[]): string {
  const last = files[files.length - 1] ?? "";
  return files.length < 2
    ? last
    : `${files.slice(0, -1).join(", ")} and ${last}`;
}

/** The unowned files as one summary: a count, the files per top-level directory (busiest first), and the first examples. */
function unownedSummary(unowned: readonly string[]): Finding | null {
  if (unowned.length === 0) {
    return null;
  }
  const counts = new Map<string, number>();
  for (const file of unowned) {
    const top = file.includes("/")
      ? file.slice(0, file.indexOf("/"))
      : "(root)";
    counts.set(top, (counts.get(top) ?? 0) + 1);
  }
  const groups = [...counts]
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
    .map(([dir, count]) => `${dir} ${count}`)
    .join(", ");
  const examples = unowned.slice(0, EXAMPLES).join(", ");
  const message =
    unowned.length === 1
      ? `1 tracked file is owned by no charter, by top-level directory: ${groups}; example: ${examples}`
      : `${unowned.length} tracked files are owned by no charter, by top-level directory: ${groups}; examples: ${examples}`;
  return { file: ".", line: 1, message, fix: FIX_SUMMARY };
}

/** Every tracked file's owners: an error when two charters own it; the unowned files, summarised and detailed; and each code domain two charters split. */
export const ownershipCheck: DomainCheck = ({
  documents,
  files,
}): DomainReport => {
  const findings: Finding[] = [];
  const details: Finding[] = [];
  const unowned: string[] = [];
  const straddles = new Map<string, Charter[]>();
  for (const file of files) {
    const owners = ownersOf(file, documents.charters);
    if (owners.length === 0) {
      unowned.push(file);
      details.push({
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
  const straddleWarnings: Finding[] = [];
  for (const [domain, owners] of straddles) {
    if (owners.length > 1) {
      straddleWarnings.push({
        file: domain,
        line: 1,
        message: `code domain ${domain} has files owned by more than one charter: ${listed(owners.map((owner) => owner.file))}`,
        fix: FIX_STRADDLE,
      });
    }
  }
  const summary = unownedSummary(unowned);
  return {
    findings,
    warnings:
      summary === null ? straddleWarnings : [summary, ...straddleWarnings],
    details,
  };
};
