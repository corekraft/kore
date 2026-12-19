import { beforeEach, describe, expect, it, vi } from "vitest";
import { shouldOpenStageClockTicket } from "./stage-clock-ticket.js";
import {
  openStageClockTicket,
  type StageClockTicket,
  type StageClockTicketGh,
  type StageClockTicketRequest,
} from "./stage-clock-ticket-open.js";

vi.mock("./stage-clock-ticket.js", () => ({
  shouldOpenStageClockTicket: vi.fn(),
}));

const shouldOpen = vi.mocked(shouldOpenStageClockTicket);
const SEVEN_DAYS_SECONDS = 7 * 24 * 60 * 60;
const FLAG = "app-delivery";
const STAGE = "percentage";
const TICKET: StageClockTicket = {
  number: 9001,
  url: "https://github.com/corekraft/kore/issues/9001",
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

describe("openStageClockTicket", () => {
  it("opens one ticket for the flag owner role when the rule says a ticket is due", async () => {
    shouldOpen.mockReturnValue(true);
    const { gh, createTicket } = fakeGh();

    const opened = await openStageClockTicket(
      FLAG,
      STAGE,
      SEVEN_DAYS_SECONDS,
      gh,
    );

    expect(shouldOpen).toHaveBeenCalledWith(SEVEN_DAYS_SECONDS, false);
    expect(createTicket).toHaveBeenCalledTimes(1);
    const request = createTicket.mock.calls[0]?.[0];
    expect(request?.title).toContain(FLAG);
    expect(request?.title).toContain(STAGE);
    expect(request?.body).toContain("flag owner");
    expect(opened).toEqual(TICKET);
  });

  it("opens no ticket when the rule says no ticket is due", async () => {
    shouldOpen.mockReturnValue(false);
    const { gh, createTicket } = fakeGh();

    const opened = await openStageClockTicket(
      FLAG,
      STAGE,
      SEVEN_DAYS_SECONDS - 1,
      gh,
    );

    expect(shouldOpen).toHaveBeenCalledWith(SEVEN_DAYS_SECONDS - 1, false);
    expect(createTicket).not.toHaveBeenCalled();
    expect(opened).toBeUndefined();
  });

  it("tells the rule a ticket is open when the list finds one, and creates none", async () => {
    shouldOpen.mockReturnValue(false);
    const { gh, createTicket } = fakeGh([TICKET]);

    const opened = await openStageClockTicket(
      FLAG,
      STAGE,
      SEVEN_DAYS_SECONDS,
      gh,
    );

    expect(shouldOpen).toHaveBeenCalledWith(SEVEN_DAYS_SECONDS, true);
    expect(createTicket).not.toHaveBeenCalled();
    expect(opened).toBeUndefined();
  });

  it("lists the open tickets of this flag and stage before it creates a ticket", async () => {
    shouldOpen.mockReturnValue(true);
    const { gh, listOpenTickets, createTicket } = fakeGh();

    await openStageClockTicket(FLAG, STAGE, SEVEN_DAYS_SECONDS, gh);

    expect(listOpenTickets).toHaveBeenCalledWith(FLAG, STAGE);
    expect(listOpenTickets.mock.invocationCallOrder[0]).toBeLessThan(
      createTicket.mock.invocationCallOrder[0] ?? Infinity,
    );
  });

  it("stops before it asks the rule or creates a ticket when the list of open tickets fails", async () => {
    const failure = new Error("gh issue list exited with code 1");
    const listOpenTickets = vi.fn(async () => {
      throw failure;
    });
    const createTicket = vi.fn(
      async (_request: StageClockTicketRequest) => TICKET,
    );
    const gh: StageClockTicketGh = { listOpenTickets, createTicket };

    await expect(
      openStageClockTicket(FLAG, STAGE, SEVEN_DAYS_SECONDS, gh),
    ).rejects.toBe(failure);
    expect(shouldOpen).not.toHaveBeenCalled();
    expect(createTicket).not.toHaveBeenCalled();
  });
});
