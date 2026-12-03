import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { ParsedArgs } from "./flags.js";

export type Mutate = (
  label: string,
  work: (runner: Runner) => Promise<number>,
) => Promise<number>;

export interface CommandContext {
  command: string;
  action: string | undefined;
  parsed: ParsedArgs;
  repository: Repository;
  environmentName: string;
  runner: Runner;
  json: boolean;
  mutate: Mutate;
}

export interface CommandSpec {
  mutations: readonly string[];
  noAction?: boolean;
  alwaysMutates?: boolean;
  run(context: CommandContext): Promise<number>;
}

export type ActionHandler = (
  context: CommandContext,
  runner: Runner,
) => Promise<void>;

export async function mutateAction(
  context: CommandContext,
  actions: Record<string, ActionHandler>,
  label: string = `${context.command} ${context.action ?? ""}`,
): Promise<number> {
  return await context.mutate(label, async (runner) => {
    await actions[context.action ?? ""]?.(context, runner);
    return 0;
  });
}
