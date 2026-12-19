import { CAPABILITY_LINE_FORMAT, FORMAT_REFUSAL } from "./line.js";

const CAPABILITY_PREFIX = "Capability: ";
const TRAILING_NEWLINES = /(?:\r?\n)+$/;
const LINE_END = /\r?\n/;
const ALREADY_REFUSAL =
  "The body already has a Capability line. Edit that line. Do not add a second one.";

export interface TicketBody {
  number: number;
  body: string;
}

function hasCapabilityLine(body: string): boolean {
  return body
    .split(LINE_END)
    .some((line) => line.trim().startsWith(CAPABILITY_PREFIX));
}

export function addCapabilityLine(body: string, line: string): string {
  if (!CAPABILITY_LINE_FORMAT.test(line)) {
    throw new Error(FORMAT_REFUSAL);
  }
  if (hasCapabilityLine(body)) {
    throw new Error(ALREADY_REFUSAL);
  }
  return `${body.replace(TRAILING_NEWLINES, "")}\n\n${line}\n`;
}

export function ticketsLacking(tickets: readonly TicketBody[]): number[] {
  const lacking = new Set(
    tickets
      .filter((ticket) => !hasCapabilityLine(ticket.body))
      .map((ticket) => ticket.number),
  );
  return [...lacking].sort((a, b) => a - b);
}
