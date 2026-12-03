import { matchesGlob } from "node:path";
import type { DomainCheck, DomainReport } from "./domain-checks.js";
import type { Charter } from "./domain-documents.js";
import type { Finding } from "./markdown.js";

const CODE_DOMAIN = /^(tools\/[^/]+\/src\/[^/]+)\/.+$/;

const EXAMPLES = 20;

const FIX_OVERLAP =
  "keep the file in one charter's owns: and remove the glob that claims it from the other";
const FIX_SUMMARY =
  "add a glob for each to a charter's owns: (harness hook kb-check --list-unowned names every file)";
const FIX_UNOWNED = "add a glob for it to a charter's owns:";
const FIX_STRADDLE =
  "split the code domain, or adjust the owns: globs so one charter owns all of it";

function literalPrefix(glob: string): string {
  const at = glob.search(/[*?[\]{}()!+@\\]/);
  return at === -1 ? glob : glob.slice(0, at);
}

function ownersOf(path: string, charters: readonly Charter[]): Charter[] {
  return charters.filter((charter) =>
    charter.owns.some(
      (glob) => path.startsWith(literalPrefix(glob)) && matchesGlob(path, glob),
    ),
  );
}

function listed(files: readonly string[]): string {
  const last = files[files.length - 1] ?? "";
  return files.length < 2
    ? last
    : `${files.slice(0, -1).join(", ")} and ${last}`;
}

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
