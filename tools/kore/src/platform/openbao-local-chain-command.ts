import type { Repository } from "../config/index.js";
import { reasonOf } from "./openbao-local-login-calls.js";
import { checkPreflight } from "./openbao-local-chain-preflight.js";
import { runChain, type ChainRecord } from "./openbao-local-chain-run.js";
import { ChainActions, type ChainDeps } from "./openbao-local-chain-actions.js";
import {
  watchNamespaces,
  type NamespaceProbe,
  type NamespaceRecord,
} from "./openbao-local-chain-namespaces.js";
import {
  reconcileKeptWrites,
  runChainWayBack,
  type KeptRecord,
  type WayBackPort,
  type WayBackRecord,
} from "./openbao-local-chain-way-back.js";
import {
  chainSteps,
  describeSteps,
  type ChainStep,
} from "./openbao-local-chain-steps.js";

const unprobed: NamespaceProbe = { uidOf: async () => undefined };

export interface WayBackSetup {
  port: WayBackPort;
  record: () => Promise<WayBackRecord | undefined>;
}

export interface CommandDeps {
  print: (line: string) => void;
  error: (line: string) => void;
  loadRepository: () => Promise<Repository>;
  currentContext: () => Promise<string>;
  openRecord: () => Promise<ChainRecord & NamespaceRecord & KeptRecord>;
  buildDeps: (repository: Repository) => ChainDeps;
  steps?: readonly ChainStep[];
  namespaces?: NamespaceProbe;
  wayBack?: WayBackSetup;
  startCheck?: (check: {
    probe: NamespaceProbe;
    steps: readonly ChainStep[];
    chain: ChainRecord;
    print: (line: string) => void;
  }) => Promise<void>;
}

export function parseChainArgs(args: readonly string[]): {
  apply: boolean;
  wayBack: boolean;
} {
  const unknown = args.find((arg) => arg !== "--apply" && arg !== "--way-back");
  if (unknown !== undefined) {
    throw new Error(
      `No flag named ${unknown}. The chain takes --apply, which runs each step, and --way-back, which removes the namespaces a run made. Without either, the chain prints its steps and changes nothing.`,
    );
  }
  const apply = args.includes("--apply");
  const wayBack = args.includes("--way-back");
  if (apply && wayBack) {
    throw new Error(
      "--apply and --way-back cannot be given together. Run mise run secrets-local-chain -- --apply to run the steps, or mise run secrets-local-chain-way-back to remove what a run made.",
    );
  }
  return { apply, wayBack };
}

async function runWayBackCommand(deps: CommandDeps): Promise<number> {
  if (deps.wayBack === undefined) {
    deps.error(
      "The way back is not wired to a cluster and a record here. Nothing is removed. Ask the lead how to proceed.",
    );
    return 1;
  }
  try {
    return await runChainWayBack({
      port: deps.wayBack.port,
      record: await deps.wayBack.record(),
      print: deps.print,
      error: deps.error,
    });
  } catch (error) {
    deps.error(reasonOf(error));
    return 1;
  }
}

async function runApplyCommand(
  steps: readonly ChainStep[],
  deps: CommandDeps,
): Promise<number> {
  try {
    const repository = await deps.loadRepository();
    checkPreflight(repository.environment, await deps.currentContext());
    const actions = new ChainActions(deps.buildDeps(repository));
    const record = await deps.openRecord();
    if (deps.namespaces !== undefined && deps.startCheck !== undefined) {
      await deps.startCheck({
        probe: deps.namespaces,
        steps,
        chain: record,
        print: deps.print,
      });
    }
    await reconcileKeptWrites(deps.namespaces ?? unprobed, record, deps.print);
    const outcome = await runChain({
      steps,
      record,
      run: (action, context) =>
        deps.namespaces === undefined
          ? actions.run(action, context)
          : watchNamespaces(deps.namespaces, record, () =>
              actions.run(action, context),
            ),
      print: deps.print,
    });
    return outcome.status === "complete" ? 0 : 1;
  } catch (error) {
    deps.error(reasonOf(error));
    return 1;
  }
}

export async function runChainCommand(
  args: readonly string[],
  deps: CommandDeps,
): Promise<number> {
  let parsed: ReturnType<typeof parseChainArgs>;
  try {
    parsed = parseChainArgs(args);
  } catch (error) {
    deps.error(reasonOf(error));
    return 2;
  }
  if (parsed.wayBack) {
    return runWayBackCommand(deps);
  }
  const steps = deps.steps ?? chainSteps;
  if (!parsed.apply) {
    for (const line of describeSteps(steps)) {
      deps.print(line);
    }
    deps.print("Nothing is changed. Run again with --apply to run the steps.");
    return 0;
  }
  return runApplyCommand(steps, deps);
}
