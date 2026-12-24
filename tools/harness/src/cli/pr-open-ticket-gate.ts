import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { readTicketPattern } from "./pr-open-ticket.js";

export interface TicketGateInput {
  repo: string;
  issue: number;
  pattern: string;
  patternOverride: string | undefined;
  mode: "audit" | "enforce";
  activation?: boolean;
  stagedRelease?: boolean;
}

export async function ticketGate(
  runner: Pick<Runner, "run">,
  root: string,
  input: TicketGateInput,
): Promise<string | undefined> {
  let ticket: string | undefined;
  try {
    ticket = await readTicketPattern(runner, root, input.repo, input.issue, {
      activation: input.activation === true,
      stagedRelease: input.stagedRelease === true,
    });
  } catch (error) {
    if (!(error instanceof JudgeError)) {
      throw error;
    }
    return judged(error.message, input.mode, error);
  }
  const refusal = mismatchRefusal(ticket, input.pattern, input.patternOverride);
  return refusal === undefined
    ? undefined
    : judged(refusal, input.mode, new JudgeError(refusal));
}

function judged(
  message: string,
  mode: TicketGateInput["mode"],
  error: JudgeError,
): string | undefined {
  if (mode === "enforce") {
    throw error;
  }
  return message;
}

export function mismatchRefusal(
  ticket: string | undefined,
  pattern: string,
  patternOverride: string | undefined,
): string | undefined {
  if (
    ticket === undefined ||
    ticket === pattern ||
    patternOverride !== undefined
  ) {
    return undefined;
  }
  return `pattern mismatch: the ticket names safety pattern ${ticket}, but --pattern is ${pattern}. Pass --pattern ${ticket}, or pass --pattern-override "<reason>" with the reason ${pattern} fits this change, then rerun \`harness pr open\`.`;
}
