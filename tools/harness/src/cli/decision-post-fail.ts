import type { CommandContext } from "../runtime/index.js";

export const FAILED = 1;
export const USAGE = 2;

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
