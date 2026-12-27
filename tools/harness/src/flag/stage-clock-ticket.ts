const SECONDS_PER_DAY = 24 * 60 * 60;
const STAGE_CLOCK_TICKET_AGE_SECONDS = 7 * SECONDS_PER_DAY;

export function shouldOpenStageClockTicket(
  ageSeconds: number,
  openTicketExists: boolean,
): boolean {
  return ageSeconds >= STAGE_CLOCK_TICKET_AGE_SECONDS && !openTicketExists;
}
