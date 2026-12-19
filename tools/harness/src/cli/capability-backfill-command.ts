import { repositoryTree } from "../capability/index.js";
import { format, readDomainDocuments, type TreeDeps } from "../kb/index.js";
import {
  CommandError,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { backfillHelp } from "./capability-backfill-help.js";

export interface EntriesReport {
  code: number;
  stdout: string;
  stderr: string;
}

const DOMAIN_FILE = /^docs\/domains\/([^/]+)\/CAPABILITIES\.md$/;
const NO_MODE =
  "harness capability backfill takes one mode. Give --entries <domain>, then rerun.";

const pathOf = (domain: string): string =>
  `docs/domains/${domain}/CAPABILITIES.md`;

function domainsOf(tree: TreeDeps): string[] {
  return tree
    .files()
    .flatMap((file) => DOMAIN_FILE.exec(file)?.[1] ?? [])
    .sort();
}

function byId(left: { id: string }, right: { id: string }): number {
  if (left.id === right.id) {
    return 0;
  }
  return left.id < right.id ? -1 : 1;
}

export function entriesReport(domain: string, tree: TreeDeps): EntriesReport {
  const domains = domainsOf(tree);
  if (!domains.includes(domain)) {
    return {
      code: 1,
      stdout: "",
      stderr: `No CAPABILITIES.md file exists for the domain "${domain}". The domains are: ${domains.join(", ")}. Rerun with one of them.\n`,
    };
  }
  const file = pathOf(domain);
  const documents = readDomainDocuments(tree);
  const problems = documents.problems.filter(
    (problem) => problem.file === file,
  );
  if (problems.length > 0) {
    return {
      code: 1,
      stdout: "",
      stderr: problems.map((problem) => `${format(problem)}\n`).join(""),
    };
  }
  const entries = documents.capabilities
    .filter((capability) => capability.file === file)
    .sort(byId);
  if (entries.length === 0) {
    return {
      code: 0,
      stdout: `The domain ${domain} has no capability entries.\n`,
      stderr: "",
    };
  }
  return {
    code: 0,
    stdout: entries.map((entry) => `${entry.id}\t${entry.title}\n`).join(""),
    stderr: "",
  };
}

async function run(context: CommandContext): Promise<number> {
  const { deps, options } = context;
  const domain = options["entries"];
  if (typeof domain !== "string" || domain === "") {
    throw new CommandError(NO_MODE);
  }
  const root = await deps.root();
  const tree = await repositoryTree(deps.runner, deps.fs, root);
  const report = entriesReport(domain, tree);
  if (report.stdout !== "") {
    deps.stdout(report.stdout);
  }
  if (report.stderr !== "") {
    deps.stderr(report.stderr);
  }
  return report.code;
}

export const backfillCommand = {
  summary: "print the capability entries of one domain's CAPABILITIES.md",
  options: { entries: "string" },
  help: backfillHelp,
  run,
} satisfies Command;
