import type { Runner } from "../runtime/index.js";
import type { StageClockTicketGh } from "./stage-clock-ticket-open.js";

export function stageClockGhOf(
  _runner: Pick<Runner, "run">,
  _repo: string,
): StageClockTicketGh {
  return {
    async listOpenTickets() {
      return [];
    },
    async createTicket() {
      return { number: 0, url: "" };
    },
  };
}
