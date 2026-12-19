import type {
  StageClockTicket,
  StageClockTicketGh,
} from "./stage-clock-ticket-open.js";

export async function openRetirementTicket(
  flag: string,
  ageSeconds: number,
  gh: StageClockTicketGh,
): Promise<StageClockTicket | undefined> {
  void flag;
  void ageSeconds;
  void gh;
  return undefined;
}
