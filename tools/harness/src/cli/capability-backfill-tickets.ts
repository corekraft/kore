import { CommandError } from "../runtime/index.js";

export type Selection = {
  label?: string;
  from?: number;
  to?: number;
  tickets?: number[];
};

const TICKET_NUMBER = /^[1-9][0-9]*$/;
const NEEDS_MODE =
  "This mode needs --label <product> or --tickets <n,n,...>. Add one, then rerun.";
const TICKETS_WITH_RANGE =
  "--tickets cannot go with --from or --to. Use one form, then rerun.";

const textOf = (value: string | boolean | undefined): string | undefined =>
  typeof value === "string" ? value : undefined;

const isTicketNumber = (text: string): boolean => TICKET_NUMBER.test(text);

function badNumber(flag: string, text: string): CommandError {
  return new CommandError(
    `--${flag} must be a ticket number such as 5240. It was "${text}". Fix it, then rerun.`,
  );
}

function ticketsOf(text: string): number[] {
  const parts = text.split(",");
  if (!parts.every(isTicketNumber)) {
    throw new CommandError(
      `--tickets must be ticket numbers split by commas, such as 5240,5242. It was "${text}". Fix it, then rerun.`,
    );
  }
  const numbers = new Set(parts.map(Number));
  return [...numbers].sort((left, right) => left - right);
}

export function selectionOf(
  options: Record<string, string | boolean>,
): Selection {
  const label = textOf(options.label);
  const from = textOf(options.from);
  const to = textOf(options.to);
  const tickets = textOf(options.tickets);
  if (label === undefined && tickets === undefined) {
    throw new CommandError(NEEDS_MODE);
  }
  if (tickets !== undefined && (from !== undefined || to !== undefined)) {
    throw new CommandError(TICKETS_WITH_RANGE);
  }
  if (from !== undefined && !isTicketNumber(from)) {
    throw badNumber("from", from);
  }
  if (to !== undefined && !isTicketNumber(to)) {
    throw badNumber("to", to);
  }
  if (from !== undefined && to !== undefined && Number(from) > Number(to)) {
    throw new CommandError(
      `--from ${from} is above --to ${to}. Swap them, then rerun.`,
    );
  }
  const selection: Selection = {};
  if (label !== undefined) {
    selection.label = label;
  }
  if (from !== undefined) {
    selection.from = Number(from);
  }
  if (to !== undefined) {
    selection.to = Number(to);
  }
  if (tickets !== undefined) {
    selection.tickets = ticketsOf(tickets);
  }
  return selection;
}

export function flat(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
