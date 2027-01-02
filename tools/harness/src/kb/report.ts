import { CommandError } from "../runtime/index.js";
import { domainWarnings } from "./domain-checks.js";
import {
  checkedDomain,
  domainOption,
  findingsInDomain,
} from "./domain-scope.js";
import { findings } from "./findings.js";
import type { Finding } from "./markdown.js";
import { staleDocuments, type HistoryDeps } from "./stale.js";

export interface KbDeps extends HistoryDeps {
  adrPath(number: string): Promise<string>;
  audit?(): Promise<{ text: string; failing: boolean }>;
  flagAudit?(): Promise<string[]>;
  repositoryProblems?(): Promise<string[]>;
  rankingProblems?(): Promise<Finding[]>;
  capabilityProblems?(): Promise<{
    findings: Finding[];
    lines: string[];
    warnings: Finding[];
  }>;
}

const notAlready = (known: Finding[], extra: Finding[]): Finding[] => {
  const printed = new Set(known.map(format));
  return extra.filter((item) => !printed.has(format(item)));
};

export function format(problem: Finding): string {
  return `${problem.file}:${problem.line}: ${problem.message}; ${problem.fix}`;
}

export async function run(
  argv: readonly string[],
  deps: KbDeps,
  log: (line: string) => void,
): Promise<number> {
  const status = await runChecks(argv, deps, log);
  const audit = deps.audit?.bind(deps);
  if (!audit) {
    return status;
  }
  const failed = await printAudit(audit, log);
  if (failed) {
    const strict = argv.includes("--strict");
    log(
      strict
        ? "kb-check: skill audit failed"
        : "kb-check: skill audit failed (warn mode; --strict fails on it)",
    );
    return strict ? 1 : status;
  }
  return status;
}

async function printAudit(
  audit: () => Promise<{ text: string; failing: boolean }>,
  log: (line: string) => void,
): Promise<boolean> {
  let report: { text: string; failing: boolean };
  try {
    report = await audit();
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    log(
      `skill audit: not run (${error.message}); run \`node skills/bin/harness.mjs skill audit\` to see the cause`,
    );
    return true;
  }
  log("skill audit:");
  for (const line of report.text.trimEnd().split("\n")) {
    log(`  ${line}`.trimEnd());
  }
  return report.failing;
}

async function printProblems(
  deps: KbDeps,
  log: (line: string) => void,
  listDetails: boolean,
  domain: string | undefined,
): Promise<{ total: number; warnings: Finding[] }> {
  if (domain !== undefined) {
    checkedDomain(domain, deps.files());
  }
  const { adrMarkerFindings } = await import("./adr-markers.js");
  const { decidedByFindings } = await import("./decided-by-check.js");
  const capability = (await deps.capabilityProblems?.()) ?? {
    findings: [],
    lines: [],
    warnings: [],
  };
  const known = [
    ...findings(deps),
    ...(await adrMarkerFindings(deps, (number) => deps.adrPath(number))),
    ...(await decidedByFindings(deps, (number) => deps.adrPath(number))),
    ...((await deps.rankingProblems?.()) ?? []),
  ];
  const problems = [...known, ...notAlready(known, capability.findings)];
  const shown =
    domain === undefined ? problems : findingsInDomain(domain, problems);
  for (const problem of shown) {
    log(format(problem));
  }
  const repository = [
    ...((await deps.repositoryProblems?.()) ?? []),
    ...capability.lines,
  ];
  for (const line of repository) {
    log(line);
  }
  const { warnings, details } = domainWarnings(deps);
  for (const warning of [
    ...capability.warnings,
    ...warnings,
    ...(listDetails ? details : []),
  ]) {
    log(`warning: ${format(warning)}`);
  }
  return { total: shown.length + repository.length, warnings };
}

async function runChecks(
  argv: readonly string[],
  deps: KbDeps,
  log: (line: string) => void,
): Promise<number> {
  const strict = argv.includes("--strict");
  const { total, warnings } = await printProblems(
    deps,
    log,
    argv.includes("--list-unowned"),
    domainOption(argv),
  );
  const stale = await staleDocuments(deps);
  for (const item of stale) {
    log(
      `stale: ${item.document} was last verified ${item.verified}, but ${item.path} changed ${item.date}; re-read it and update last-verified`,
    );
  }
  const flags = (await deps.flagAudit?.()) ?? [];
  for (const line of flags) {
    log(`flag: ${line}`);
  }
  const staleNote = () => {
    if (stale.length > 0) {
      log(
        `kb-check: ${stale.length} stale ${stale.length === 1 ? "document" : "documents"} (warn only)`,
      );
    }
    if (flags.length > 0) {
      log(
        `kb-check: ${flags.length} flag audit ${flags.length === 1 ? "warning" : "warnings"} (warn only)`,
      );
    }
    if (warnings.length > 0) {
      log(
        `kb-check: ${warnings.length} domain ${warnings.length === 1 ? "warning" : "warnings"} (warn only)`,
      );
    }
  };
  if (total === 0) {
    if (stale.length === 0 && flags.length === 0 && warnings.length === 0) {
      log("kb-check: clean");
    } else {
      staleNote();
    }
    return 0;
  }
  const noun = total === 1 ? "finding" : "findings";
  log(
    strict
      ? `kb-check: ${total} ${noun}`
      : `kb-check: ${total} ${noun} (warn mode; --strict fails on them)`,
  );
  staleNote();
  return strict ? 1 : 0;
}
