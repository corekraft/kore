import { dirname, join } from "node:path";
import { DEFAULT_LIMIT, fileState, readHandoff, relayRun } from "../relay/index.js";
import { withEnvironmentLock, type Runner } from "../runtime/index.js";
import type { CommandContext } from "./context.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";

export async function mainCheckoutOf(runner: Runner, cwd: string): Promise<string> {
  const { stdout } = await runner.run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd });
  return dirname(stdout.trim());
}

export async function relayRunCommand(context: CommandContext): Promise<number> {
  const usage = "Usage: kore relay run --goal <issue> --owner <login> [--limit <n>]";
  const goal = Number(stringFlag(context.parsed, "goal"));
  const owner = stringFlag(context.parsed, "owner");
  const limit = Number(stringFlag(context.parsed, "limit") ?? DEFAULT_LIMIT);
  if (context.action !== "run") {
    throw new Error(`kore relay has one action, run, and got ${context.action ?? "none"}. ${usage}`);
  }
  if (!Number.isInteger(goal) || goal < 1 || owner === undefined || !Number.isInteger(limit) || limit < 1) {
    throw new Error(`kore relay run needs --goal <issue number> and --owner <login>, and --limit as a whole number from 1, default ${DEFAULT_LIMIT}. ${usage}`);
  }
  const root = await mainCheckoutOf(context.runner, context.repository.root);
  const state = fileState(join(root, ".kore", "state", "relay", `run-${goal}.json`));
  const locked = <T>(name: string, work: () => Promise<T>) => withEnvironmentLock(root, name, work);
  await relayRun({ goal, owner, limit, repoRoot: root }, { runner: context.runner, state, locked, readHandoff: (slice, title) => readHandoff(root, slice, title) }, (tick) => print(tick, true));
  return 0;
}
