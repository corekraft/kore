import type { Repository } from "../config/index.js";
import { reasonOf } from "./openbao-local-login-calls.js";
import { checkPreflight } from "./openbao-local-chain-preflight.js";
import { runChain, type ChainRecord } from "./openbao-local-chain-run.js";
import { ChainActions, type ChainDeps } from "./openbao-local-chain-actions.js";
import {
  chainSteps,
  describeSteps,
  type ChainStep,
} from "./openbao-local-chain-steps.js";

export interface CommandDeps {
  print: (line: string) => void;
  error: (line: string) => void;
  loadRepository: () => Promise<Repository>;
  currentContext: () => Promise<string>;
  openRecord: () => Promise<ChainRecord>;
  buildDeps: (repository: Repository) => ChainDeps;
  steps?: readonly ChainStep[];
}

export function parseChainArgs(args: readonly string[]): { apply: boolean } {
  const unknown = args.find((arg) => arg !== "--apply");
  if (unknown !== undefined) {
    throw new Error(
      `No flag named ${unknown}. The chain takes --apply, which runs each step. Without it, the chain prints its steps and changes nothing.`,
    );
  }
  return { apply: args.includes("--apply") };
}

export async function runChainCommand(
  args: readonly string[],
  deps: CommandDeps,
): Promise<number> {
  let apply: boolean;
  try {
    apply = parseChainArgs(args).apply;
  } catch (error) {
    deps.error(reasonOf(error));
    return 2;
  }
  const steps = deps.steps ?? chainSteps;
  if (!apply) {
    for (const line of describeSteps(steps)) {
      deps.print(line);
    }
    deps.print("Nothing is changed. Run again with --apply to run the steps.");
    return 0;
  }
  try {
    const repository = await deps.loadRepository();
    checkPreflight(repository.environment, await deps.currentContext());
    const actions = new ChainActions(deps.buildDeps(repository));
    const outcome = await runChain({
      steps,
      record: await deps.openRecord(),
      run: (action, context) => actions.run(action, context),
      print: deps.print,
    });
    return outcome.status === "complete" ? 0 : 1;
  } catch (error) {
    deps.error(reasonOf(error));
    return 1;
  }
}
