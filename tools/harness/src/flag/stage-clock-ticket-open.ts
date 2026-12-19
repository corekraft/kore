import type { FlagStage } from "./manifest.js";
import { shouldOpenStageClockTicket } from "./stage-clock-ticket.js";

export const STAGE_CLOCK_TICKET_LABELS = [
  "ready-for-agent",
  "shape:dev-tooling",
  "product-app-flags",
];

export interface StageClockTicket {
  number: number;
  url: string;
}

export interface StageClockTicketRequest {
  title: string;
  body: string;
  labels: readonly string[];
}

export interface StageClockTicketGh {
  listOpenTickets(flag: string, stage: FlagStage): Promise<StageClockTicket[]>;
  createTicket(request: StageClockTicketRequest): Promise<StageClockTicket>;
}

function ticketBody(flag: string, stage: FlagStage): string {
  return [
    "For the flag owner role.",
    "",
    `Flag \`${flag}\` has been in stage \`${stage}\` for 7 days. Decide whether the flag moves to its next stage, and record the decision on this ticket.`,
    "",
    `stage-clock-ticket: ${flag} ${stage}`,
    "",
  ].join("\n");
}

export async function openStageClockTicket(
  flag: string,
  stage: FlagStage,
  ageSeconds: number,
  gh: StageClockTicketGh,
): Promise<StageClockTicket | undefined> {
  const openTickets = await gh.listOpenTickets(flag, stage);
  if (!shouldOpenStageClockTicket(ageSeconds, openTickets.length > 0)) {
    return undefined;
  }
  return gh.createTicket({
    title: `Stage clock: flag ${flag} has been in stage ${stage} for 7 days`,
    body: ticketBody(flag, stage),
    labels: STAGE_CLOCK_TICKET_LABELS,
  });
}
