import { decisionScheduleOn } from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { decisionAnswerCommands } from "./decision-answer-commands.js";
import { decisionDefaultCommands } from "./decision-default-commands.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { decisionScheduleHelp } from "./decision-schedule-help.js";

const FAILED = 1;
const OFF =
  "decision-schedule is off, so this run does nothing: decision answer, decision inbox and decision default run only when it is on.\n";

interface Step {
  readonly name: string;
  readonly command: Command;
}

const STEPS: readonly Step[] = [
  {
    name: "decision answer",
    command: decisionAnswerCommands["answer"] as Command,
  },
  {
    name: "decision inbox",
    command: decisionInboxCommands["inbox"] as Command,
  },
  {
    name: "decision default",
    command: decisionDefaultCommands["default"] as Command,
  },
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface Pass {
  readonly failed: boolean;
  readonly thrown: { readonly error: unknown } | undefined;
}

async function runSteps(context: CommandContext): Promise<Pass> {
  const { deps } = context;
  const plain: CommandContext = { ...context, options: {}, json: false };
  let failed = false;
  let thrown: { readonly error: unknown } | undefined;
  for (const step of STEPS) {
    deps.stdout(`decision schedule: running ${step.name}\n`);
    try {
      const code = await step.command.run(plain);
      if (code !== 0) {
        failed = true;
        deps.stderr(
          `decision schedule: ${step.name} exited ${code}; the next command still runs\n`,
        );
      }
    } catch (error) {
      failed = true;
      thrown ??= { error };
      deps.stderr(
        `decision schedule: ${step.name} threw: ${errorMessage(error)}; the next command still runs\n`,
      );
    }
  }
  return { failed, thrown };
}

async function scheduleRun(context: CommandContext): Promise<number> {
  const { deps } = context;
  try {
    if (!(await decisionScheduleOn(deps.fs, await deps.root()))) {
      deps.stdout(OFF);
      return 0;
    }
  } catch (error) {
    if (error instanceof FlagError) {
      deps.stderr(`${error.message}\n`);
      return FAILED;
    }
    throw error;
  }
  const { failed, thrown } = await runSteps(context);
  if (thrown !== undefined) {
    throw thrown.error;
  }
  return failed ? FAILED : 0;
}

export const decisionScheduleCommands: Record<string, Command> = {
  schedule: {
    summary:
      "run decision answer, decision inbox and decision default in that order, each with no flags, while the local overlay's decision-schedule flag is on; with it off, it does nothing",
    help: decisionScheduleHelp,
    run: scheduleRun,
  },
};
