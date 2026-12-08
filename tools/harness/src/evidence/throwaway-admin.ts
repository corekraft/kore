import { randomBytes } from "node:crypto";
import { CommandError, type Runner } from "../runtime/index.js";

export const THROWAWAY_FLAG = "--throwaway-admin-password-stdin";

export const NO_THROWAWAY_NOTE =
  "The built kore CLI has no --throwaway-admin-password-stdin, so these renders were given no throwaway admin password. The random Grafana admin password can make them differ.";

export type ThrowawayPasswordFor = (
  runner: Runner,
  cli: string,
) => Promise<string | undefined>;

async function takesThrowawayFlag(
  runner: Runner,
  cli: string,
): Promise<boolean> {
  const usage = await runner.run("node", [cli, "help"]);
  if (usage.code !== 0) {
    throw new CommandError(
      `the built kore CLI could not print its usage (exited ${usage.code}): ${usage.stderr.trim() || "no output"}. Rebuild kore with npm --prefix tools/kore run build, then rerun.`,
    );
  }
  return usage.stdout.includes(THROWAWAY_FLAG);
}

export function withStdinPipe(
  runner: Runner,
  password: string | undefined,
): Runner {
  if (password === undefined) {
    return runner;
  }
  return {
    run: (command, args, options) =>
      command === "node"
        ? runner.run("sh", ["-c", 'cat | node "$@"', "node", ...args], options)
        : runner.run(command, args, options),
  };
}

export const throwawayPasswordFor: ThrowawayPasswordFor = async (
  runner,
  cli,
) => {
  if (!(await takesThrowawayFlag(runner, cli))) {
    return undefined;
  }
  return randomBytes(32).toString("hex");
};
