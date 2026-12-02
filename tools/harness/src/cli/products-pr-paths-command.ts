import {
  auditPrPaths,
  linkedIssuesOf,
  ownersFrom,
  parseCrossDomainTable,
  parseProductTable,
  ProductsError,
  readCharters,
  readIssueLabels,
  readPullRequest,
  type LinkedIssue,
  type PrPathsReport,
} from "../products/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { prPathsHelp } from "./products-pr-paths-help.js";
import { guardRefusals, repoOf } from "./products-support.js";

const CONTEXT_MAP = "docs/domains/context-map.md";
const WHY =
  "the audit reads a repository's pull request and the issue it links, and a repository is named explicitly, never by default.";
const USAGE = "Run `harness products pr-paths <pr> --repo <owner/name>`.";
const PR_NUMBER = /^\d+$/;

function counted(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function prNumberOf(operand: string | undefined): number {
  if (
    operand === undefined ||
    !PR_NUMBER.test(operand) ||
    Number(operand) < 1
  ) {
    throw new ProductsError(`Missing or invalid PR number. ${USAGE}`);
  }
  return Number(operand);
}

function linesOf(report: PrPathsReport): string[] {
  const summary = `audit: ${counted(report.checked, "changed path")} checked, ${report.outside.length} outside. Audit mode reports findings and does not fail.`;
  if (report.reason !== undefined) {
    return [`PR #${report.pr}: not audited, ${report.reason}`, summary];
  }
  const head = `PR #${report.pr} (issue #${report.issue}, product-${report.product})`;
  if (report.outside.length === 0) {
    return [`${head}: every changed path is inside its owns`, summary];
  }
  return [
    `${head}: ${counted(report.outside.length, "changed path")} outside its owns`,
    ...report.outside.map(
      (outside) =>
        `  ${outside.path}: owned by ${outside.owners.length === 0 ? "no domain" : outside.owners.join(", ")}`,
    ),
    summary,
  ];
}

async function linkedOf(
  numbers: readonly number[],
  labelsOf: (number: number) => Promise<string[]>,
): Promise<LinkedIssue> {
  if (numbers.length > 1) {
    return { status: "several", numbers: [...numbers] };
  }
  const [number] = numbers;
  if (number === undefined) {
    return { status: "none" };
  }
  return { status: "one", number, labels: await labelsOf(number) };
}

async function runPrPaths(context: CommandContext): Promise<number> {
  const { deps, json, options, operand } = context;
  const repo = repoOf(options, WHY);
  const pr = prNumberOf(operand);
  const root = await deps.root();
  const text = await deps.fs.readFile(`${root}/${CONTEXT_MAP}`);
  const rows = parseProductTable(text);
  const crossDomain = parseCrossDomainTable(text);
  const charters = await readCharters(deps.fs, root, rows, text);
  const view = await readPullRequest(deps.runner, root, repo, pr);
  const linked = await linkedOf(linkedIssuesOf(view.body), (number) =>
    readIssueLabels(deps.runner, root, repo, number),
  );
  const report = auditPrPaths({
    pr,
    linked,
    changed: view.files,
    rows,
    owners: ownersFrom(charters, crossDomain),
  });
  if (json) {
    deps.stdout(`${JSON.stringify({ repo, mode: "audit", ...report })}\n`);
  } else {
    for (const line of linesOf(report)) {
      deps.stdout(`${line}\n`);
    }
  }
  return 0;
}

export const prPathsCommand: Command = {
  summary:
    "audit that a pull request's changed paths stay inside the product its linked issue names; reports each path outside with its owning domains and exits 0 (audit mode)",
  options: { repo: "string" },
  operand: "pr",
  help: prPathsHelp,
  run: (context) => guardRefusals(context, runPrPaths),
};
