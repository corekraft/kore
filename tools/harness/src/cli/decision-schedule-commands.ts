import { decisionScheduleOn } from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { decisionAnswerCommands } from "./decision-answer-commands.js";
import { START_ADVISORS } from "./decision-default-advisors.js";
import { decisionDefaultCommands } from "./decision-default-commands.js";
import { decisionInboxCommands } from "./decision-inbox-commands.js";
import { decisionScheduleHelp } from "./decision-schedule-help.js";

const FAILED = 1;
const OFF =
  "decision-schedule is off, so this run does nothing: decision answer, decision inbox and decision default run only when it is on.\n";

interface Step {
  readonly name: string;
  readonly command: Command;
  readonly options?: CommandContext["options"];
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
    options: { [START_ADVISORS]: true },
  },
];

interface StepResult {
  readonly name: string;
  readonly exitCode: number | null;
  readonly error?: string;
}

interface Pass {
  readonly steps: readonly StepResult[];
  readonly thrown: { readonly error: unknown } | undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function logStep(context: CommandContext, line: string): void {
  if (!context.json) {
    context.deps.stderr(line);
  }
}

function stepContext(context: CommandContext, step: Step): CommandContext {
  const { deps } = context;
  return {
    ...context,
    options: step.options ?? {},
    json: false,
    deps: context.json
      ? { ...deps, stdout: (text: string) => deps.stderr(text) }
      : deps,
  };
}

async function runOne(
  context: CommandContext,
  step: Step,
): Promise<{ readonly result: StepResult; readonly thrown?: unknown }> {
  const plain = stepContext(context, step);
  try {
    const exitCode = await step.command.run(plain);
    if (exitCode !== 0) {
      logStep(
        context,
        `decision schedule: ${step.name} exited ${exitCode}; the next command still runs\n`,
      );
    }
    return { result: { name: step.name, exitCode } };
  } catch (error) {
    logStep(
      context,
      `decision schedule: ${step.name} threw: ${errorMessage(error)}; the next command still runs\n`,
    );
    return {
      result: { name: step.name, exitCode: null, error: errorMessage(error) },
      thrown: error,
    };
  }
}

async function runSteps(context: CommandContext): Promise<Pass> {
  const steps: StepResult[] = [];
  let thrown: { readonly error: unknown } | undefined;
  for (const step of STEPS) {
    if (!context.json) {
      context.deps.stdout(`decision schedule: running ${step.name}\n`);
    }
    const outcome = await runOne(context, step);
    steps.push(outcome.result);
    if ("thrown" in outcome && thrown === undefined) {
      thrown = { error: outcome.thrown };
    }
  }
  return { steps, thrown };
}

function printPass(
  context: CommandContext,
  flagOn: boolean,
  steps: readonly StepResult[],
): void {
  const failed = steps.some((step) => step.exitCode !== 0);
  context.deps.stdout(`${JSON.stringify({ flagOn, failed, steps })}\n`);
}

async function scheduleRun(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  let on: boolean;
  try {
    on = await decisionScheduleOn(deps.fs, await deps.root());
  } catch (error) {
    if (error instanceof FlagError) {
      const message = error.message;
      deps.stderr(
        `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
      );
      return FAILED;
    }
    throw error;
  }
  if (!on) {
    if (json) {
      printPass(context, false, []);
    } else {
      deps.stdout(OFF);
    }
    return 0;
  }
  const pass = await runSteps(context);
  if (json) {
    printPass(context, true, pass.steps);
  }
  if (pass.thrown !== undefined) {
    throw pass.thrown.error;
  }
  return pass.steps.some((step) => step.exitCode !== 0) ? FAILED : 0;
}

export const decisionScheduleCommands: Record<string, Command> = {
  schedule: {
    summary:
      "run decision answer, decision inbox and decision default in that order, decision default with --start-advisors, while the local overlay's decision-schedule flag is on; with it off, it does nothing",
    help: decisionScheduleHelp,
    run: scheduleRun,
  },
};
