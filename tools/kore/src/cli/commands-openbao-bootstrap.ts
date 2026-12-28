import {
  closeBootstrapLogin,
  openBootstrapLogin,
  pauseBootstrapLogin,
  type LoginOutcome,
} from "../security/index.js";
import { mutateAction, type CommandContext } from "./context.js";
import { print } from "./output.js";

export function outcomeText(outcome: LoginOutcome): string {
  const result =
    outcome.result === undefined ? "" : `\nresult: ${outcome.result}`;
  return `happened: ${outcome.happened}\n${outcome.message}${result}`;
}

export function exitCodeOf(
  command: "pause" | "close",
  outcome: LoginOutcome,
): number {
  if (command === "pause") {
    return 0;
  }
  return outcome.result === "paused" || outcome.result === "not proved" ? 1 : 0;
}

function show(outcome: LoginOutcome, json: boolean): void {
  if (json) {
    print(outcome, true);
    return;
  }
  process.stdout.write(`${outcomeText(outcome)}\n`);
}

export async function openBootstrapCommand(
  context: CommandContext,
): Promise<number> {
  let exitCode = 0;
  const status = await mutateAction(context, {
    open: async (current, runner) => {
      show(await openBootstrapLogin(current.repository, runner), current.json);
    },
    pause: async (current, runner) => {
      const outcome = await pauseBootstrapLogin(current.repository, runner);
      exitCode = exitCodeOf("pause", outcome);
      show(outcome, current.json);
    },
    close: async (current, runner) => {
      const outcome = await closeBootstrapLogin(current.repository, runner);
      exitCode = exitCodeOf("close", outcome);
      show(outcome, current.json);
    },
  });
  return exitCode !== 0 ? exitCode : status;
}
