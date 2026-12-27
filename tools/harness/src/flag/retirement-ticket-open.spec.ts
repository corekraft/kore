import { beforeEach, describe, expect, it, vi } from "vitest";
import { shouldOpenStageClockTicket } from "./stage-clock-ticket.js";
import {
  STAGE_CLOCK_TICKET_LABELS,
  type StageClockTicket,
  type StageClockTicketGh,
  type StageClockTicketRequest,
} from "./stage-clock-ticket-open.js";
import { openRetirementTicket } from "./retirement-ticket-open.js";

vi.mock("./stage-clock-ticket.js", () => ({
  shouldOpenStageClockTicket: vi.fn(),
}));

const shouldOpen = vi.mocked(shouldOpenStageClockTicket);
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;
const FLAG = "new-cart";
const TITLE = "Retire the flag new-cart: it has served all users for 7 days";
const BODY = [
  "For the flag owner role.",
  "",
  "Flag `new-cart` has served all users for 7 days. Check that it is on for all users in each environment. Then retire it with `harness flag retire`, and record the result on this ticket.",
  "",
  "stage-clock-ticket: new-cart all-users",
  "",
].join("\n");
const TICKET: StageClockTicket = {
  number: 9002,
  url: "https://github.com/corekraft/kore/issues/9002",
};

function fakeGh(openTickets: StageClockTicket[] = []) {
  const listOpenTickets = vi.fn(async () => openTickets);
  const createTicket = vi.fn(
    async (_request: StageClockTicketRequest) => TICKET,
  );
  const gh: StageClockTicketGh = { listOpenTickets, createTicket };
  return { gh, listOpenTickets, createTicket };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("openRetirementTicket", () => {
  it("opens one retirement ticket for a flag at stage 4 that has served all users for 7 days with no open ticket", async () => {
    shouldOpen.mockReturnValue(true);
    const { gh, listOpenTickets, createTicket } = fakeGh();

    const opened = await openRetirementTicket(FLAG, SEVEN_DAYS_SECONDS, gh);

    expect(listOpenTickets).toHaveBeenCalledTimes(1);
    expect(listOpenTickets).toHaveBeenCalledWith(FLAG, "all-users");
    expect(shouldOpen).toHaveBeenCalledWith(SEVEN_DAYS_SECONDS, false);
    expect(createTicket).toHaveBeenCalledTimes(1);
    expect(createTicket.mock.calls[0]?.[0]).toEqual({
      title: TITLE,
      body: BODY,
      labels: STAGE_CLOCK_TICKET_LABELS,
    });
    expect(opened).toEqual(TICKET);
  });

  it("opens no ticket when the flag has served all users for 7 days minus one second", async () => {
    shouldOpen.mockReturnValue(false);
    const { gh, createTicket } = fakeGh();

    const opened = await openRetirementTicket(FLAG, SEVEN_DAYS_SECONDS - 1, gh);

    expect(shouldOpen).toHaveBeenCalledWith(SEVEN_DAYS_SECONDS - 1, false);
    expect(createTicket).not.toHaveBeenCalled();
    expect(opened).toBeUndefined();
  });

  it("opens no ticket when a ticket for the flag is already open", async () => {
    shouldOpen.mockReturnValue(false);
    const { gh, createTicket } = fakeGh([TICKET]);

    const opened = await openRetirementTicket(FLAG, SEVEN_DAYS_SECONDS, gh);

    expect(shouldOpen).toHaveBeenCalledWith(SEVEN_DAYS_SECONDS, true);
    expect(createTicket).not.toHaveBeenCalled();
    expect(opened).toBeUndefined();
  });

  it("ends the body with the stage clock marker line and then an empty line", async () => {
    shouldOpen.mockReturnValue(true);
    const { gh, createTicket } = fakeGh();

    await openRetirementTicket(FLAG, SEVEN_DAYS_SECONDS, gh);

    const body = createTicket.mock.calls[0]?.[0].body ?? "";
    expect(body.split("\n").slice(-2)).toEqual([
      "stage-clock-ticket: new-cart all-users",
      "",
    ]);
  });
});
