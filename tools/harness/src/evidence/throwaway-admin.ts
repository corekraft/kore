import { randomBytes } from "node:crypto";
import type { Runner } from "../runtime/index.js";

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
  return usage.code === 0 && usage.stdout.includes(THROWAWAY_FLAG);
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
