import type { FileSystem } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";

export const HELP_EXEMPT_FLAG = "gated-help-exempt";
const HELP_WORD = /(?:^|\s)(?:--help|-h)(?:\s|$)/;

export const namesHelpFlag = (command: unknown): boolean =>
  typeof command === "string" && HELP_WORD.test(command);

interface HelpCall {
  tool_name?: unknown;
  tool_input?: Record<string, unknown>;
}

export async function helpExemptOn(
  fs: FileSystem,
  root: string,
  call: HelpCall,
): Promise<boolean> {
  return (
    call.tool_name === "Bash" &&
    namesHelpFlag(call.tool_input?.["command"]) &&
    (await localFlagOn(fs, root, HELP_EXEMPT_FLAG))
  );
}
