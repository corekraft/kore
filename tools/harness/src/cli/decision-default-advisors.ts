import {
  decisionStartAdvisorOn,
  runAdvisors,
  type DefaultResult,
  type DueDecision,
} from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import { CommandError, type CommandContext } from "../runtime/index.js";
import {
  advisorPortsOf,
  type AdvisorLedger,
} from "./decision-advisor-ports.js";

export const START_ADVISORS = "start-advisors";

export async function startAdvisors(
  { deps, json, options }: CommandContext,
  repo: string,
  ledger: AdvisorLedger,
  due: readonly DueDecision[],
  results: readonly DefaultResult[],
): Promise<boolean> {
  if (options[START_ADVISORS] !== true || options["dry-run"] === true) {
    return true;
  }
  const root = await deps.root();
  try {
    if (!(await decisionStartAdvisorOn(deps.fs, root))) {
      return true;
    }
    const lines = await runAdvisors(
      advisorPortsOf(deps, root, repo, ledger),
      due,
      results,
    );
    for (const { text, failed } of lines) {
      if (failed || json) {
        deps.stderr(`${text}
`);
      } else {
        deps.stdout(`${text}
`);
      }
    }
    return lines.every(({ failed }) => !failed);
  } catch (error) {
    if (error instanceof FlagError || error instanceof CommandError) {
      deps.stderr(`${error.message}\n`);
      return false;
    }
    throw error;
  }
}
