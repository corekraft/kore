import { startJudge } from "../relay/index.js";
import type { CommandContext } from "./context.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";

export async function relayCommand(context: CommandContext): Promise<number> {
  const { action, parsed, repository, runner, json } = context;
  if (action === "run") {
    return (await import("./commands-relay-run.js")).relayRunCommand(context);
  }
  if (action !== "judge") {
    throw new Error(
      `No relay action named ${JSON.stringify(action ?? "")}. Run kore relay judge --pr <number> to start the judge of a pull request, or kore relay run --goal <issue> --owner <login> to start the turns of a goal.`,
    );
  }
  const pr = stringFlag(parsed, "pr");
  if (pr === undefined) {
    throw new Error(
      "relay judge needs --pr <number>, the pull request whose runtime proof starts its judge: kore relay judge --pr <number>",
    );
  }
  const result = await startJudge({ pr, repoRoot: repository.root }, runner);
  if ("error" in result) {
    throw new Error(result.error);
  }
  print(result, json);
  return result.started ? 0 : 1;
}
