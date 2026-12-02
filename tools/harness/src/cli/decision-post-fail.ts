// The exit codes and the failure printer of `decision post` (#2777): shared by the brief, verdict and dispatcher
// modules, so each keeps its own imports within the line budget.
import type { CommandContext } from "../runtime/index.js";

export const FAILED = 1;
export const USAGE = 2;

/** Prints an expected failure as the command's message, plus a JSON object first under --json. */
export function fail(
  { json, deps }: CommandContext,
  message: string,
  code: number,
) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}
