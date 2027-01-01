import type { Outcome } from "../cockpit/index.js";
import type { CliDeps } from "../runtime/index.js";

export function acceptRunOf(
  value: unknown,
  workflow: string,
  command: string,
): number | string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || !/^\d+$/.test(value) || Number(value) <= 0) {
    return `--accept-run must be the database id of the failed or unread run that you read, a whole number above 0, such as 9, not ${JSON.stringify(value)}. Read the run with \`gh run list --workflow ${workflow}\`, then run the command again with \`harness cockpit ${command} --accept-run <id>\`.`;
  }
  return Number(value);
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
