import type { Outcome } from "../cockpit/index.js";
import type { CliDeps } from "../runtime/index.js";

export function acceptRunOf(
  value: unknown,
  workflow: string,
  command: string,
): number[] | string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const refusal = `--accept-run must be a comma-separated list of at least 1 and at most 5 database ids of the failed or unread runs that you read, each a whole number above 0, such as 9 or 9,10, not ${JSON.stringify(value)}. Read the runs with \`gh run list --workflow ${workflow}\`, then run the command again with \`harness cockpit ${command} --accept-run <id>[,<id>]\`.`;
  if (typeof value !== "string") {
    return refusal;
  }
  const parts = value.split(",");
  if (parts.some((part) => !/^\d+$/.test(part) || Number(part) <= 0)) {
    return refusal;
  }
  const ids = [...new Set(parts.map((part) => Number(part)))];
  return ids.length > 5 ? refusal : ids;
}

export function report(deps: CliDeps, outcome: Outcome): number {
  for (const line of outcome.stderr ?? []) {
    deps.stderr(line);
  }
  if (!outcome.ok) {
    return 1;
  }
  deps.stdout(outcome.stdout);
  return 0;
}
