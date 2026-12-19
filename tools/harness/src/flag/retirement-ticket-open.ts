import {
  STAGE_CLOCK_TICKET_LABELS,
  type StageClockTicket,
  type StageClockTicketGh,
} from "./stage-clock-ticket-open.js";
import { shouldOpenStageClockTicket } from "./stage-clock-ticket.js";

function ticketBody(flag: string): string {
  return [
    "For the flag owner role.",
    "",
    `Flag \`${flag}\` has served all users for 7 days. Check that it is on for all users in each environment. Then retire it with \`harness flag retire\`, and record the result on this ticket.`,
    "",
    `stage-clock-ticket: ${flag} all-users`,
    "",
  ].join("\n");
}

export async function openRetirementTicket(
  flag: string,
  ageSeconds: number,
  gh: StageClockTicketGh,
): Promise<StageClockTicket | undefined> {
  const openTickets = await gh.listOpenTickets(flag, "all-users");
  if (!shouldOpenStageClockTicket(ageSeconds, openTickets.length > 0)) {
    return undefined;
  }
  return gh.createTicket({
    title: `Retire the flag ${flag}: it has served all users for 7 days`,
    body: ticketBody(flag),
    labels: STAGE_CLOCK_TICKET_LABELS,
  });
}
