import { describe, expect, it } from "vitest";
import { shouldOpenStageClockTicket } from "./stage-clock-ticket.js";

const ONE_DAY_SECONDS = 24 * 60 * 60;
const SEVEN_DAYS_SECONDS = 7 * ONE_DAY_SECONDS;

describe("stage clock ticket rule", () => {
  it("opens the ticket when a stage is 7 days old and no ticket is open", () => {
    expect(shouldOpenStageClockTicket(SEVEN_DAYS_SECONDS, false)).toBe(true);
  });

  it("opens the ticket when a stage is over 7 days old and no ticket is open", () => {
    expect(
      shouldOpenStageClockTicket(SEVEN_DAYS_SECONDS + ONE_DAY_SECONDS, false),
    ).toBe(true);
  });

  it("does not open the ticket when a stage is 7 days minus one second old", () => {
    expect(shouldOpenStageClockTicket(SEVEN_DAYS_SECONDS - 1, false)).toBe(
      false,
    );
  });

  it("does not open a second ticket when a stage is 7 days old and a ticket is open", () => {
    expect(shouldOpenStageClockTicket(SEVEN_DAYS_SECONDS, true)).toBe(false);
  });

  it("does not open a second ticket when a stage is over 7 days old and a ticket is open", () => {
    expect(
      shouldOpenStageClockTicket(SEVEN_DAYS_SECONDS + ONE_DAY_SECONDS, true),
    ).toBe(false);
  });
});
