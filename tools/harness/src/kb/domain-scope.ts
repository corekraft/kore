import { CommandError } from "../runtime/index.js";
import type { Finding } from "./markdown.js";

const DOMAIN_FILE = /^docs\/domains\/([^/]+)\//;
const EXAMPLES = 3;

function domainOf(file: string): string | null {
  return DOMAIN_FILE.exec(file)?.[1] ?? null;
}

export function findingsInDomain(
  domain: string,
  findings: readonly Finding[],
): Finding[] {
  return findings.filter((item) => domainOf(item.file) === domain);
}

export function checkedDomain(
  domain: string,
  files: readonly string[],
): string {
  const names = [
    ...new Set(files.map(domainOf).filter((name) => name !== null)),
  ].sort();
  if (names.includes(domain)) {
    return domain;
  }
  if (names.length === 0) {
    throw new CommandError(
      `No domain named \`${domain}\`, and no folder exists under docs/domains. Run \`git ls-files docs/domains\` to see the files.`,
    );
  }
  const examples = names
    .slice(0, EXAMPLES)
    .map((name) => `\`${name}\``)
    .join(", ");
  throw new CommandError(
    `No domain named \`${domain}\`. Name a folder under docs/domains, such as ${examples}.`,
  );
}

export function domainOption(argv: readonly string[]): string | undefined {
  const at = argv.indexOf("--domain");
  if (at === -1) {
    return undefined;
  }
  const name = argv[at + 1];
  if (name === undefined || name.startsWith("--")) {
    throw new CommandError(
      "--domain needs a domain name. Write `--domain cli`, where cli is a folder under docs/domains.",
    );
  }
  return name;
}
