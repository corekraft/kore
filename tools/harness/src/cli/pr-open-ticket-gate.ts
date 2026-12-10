import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { readTicketPattern } from "./pr-open-ticket.js";

export interface TicketGateInput {
  repo: string;
  issue: number;
  pattern: string;
  patternOverride: string | undefined;
}

export async function ticketGate(
  runner: Pick<Runner, "run">,
  root: string,
  input: TicketGateInput,
): Promise<void> {
  const ticket = await readTicketPattern(runner, root, input.repo, input.issue);
  const refusal = mismatchRefusal(ticket, input.pattern, input.patternOverride);
  if (refusal !== undefined) {
    throw new JudgeError(refusal);
  }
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
