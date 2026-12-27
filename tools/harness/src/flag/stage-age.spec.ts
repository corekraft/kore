import { describe, expect, it } from "vitest";
import { stageAgeSeconds, type HoldPeriod } from "./stage-age.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const CLOCK_START = new Date("2026-12-01T00:00:00.000Z");

const at = (days: number): Date =>
  new Date(CLOCK_START.getTime() + days * DAY_MS);

const hold = (since: number, endedAt: number | null): HoldPeriod => ({
  since: at(since),
  endedAt: endedAt === null ? null : at(endedAt),
});

describe("stageAgeSeconds counts a stage without the time under hold all", () => {
  it("counts six days with no hold as 518400 seconds", () => {
    expect(stageAgeSeconds(CLOCK_START, at(6), [])).toBe(518_400);
  });

  it("counts seven days with no hold as 604800 seconds", () => {
    expect(stageAgeSeconds(CLOCK_START, at(7), [])).toBe(604_800);
  });

  it("leaves a two day hold out of a seven day span, counting five days", () => {
    expect(stageAgeSeconds(CLOCK_START, at(7), [hold(2, 4)])).toBe(432_000);
  });

  it("counts a hold that began before the clock start only from the clock start", () => {
    expect(stageAgeSeconds(CLOCK_START, at(5), [hold(-1, 2)])).toBe(259_200);
  });

  it("counts a hold with no end time up to now", () => {
    expect(stageAgeSeconds(CLOCK_START, at(7), [hold(2, null)])).toBe(172_800);
  });

  it("counts overlapping holds once", () => {
    expect(stageAgeSeconds(CLOCK_START, at(7), [hold(1, 4), hold(2, 5)])).toBe(
      259_200,
    );
  });

  it("counts adjacent holds once", () => {
    expect(stageAgeSeconds(CLOCK_START, at(7), [hold(1, 2), hold(2, 3)])).toBe(
      432_000,
    );
  });

  it("ignores a hold that begins after now", () => {
    expect(stageAgeSeconds(CLOCK_START, at(7), [hold(8, null)])).toBe(604_800);
  });

  it("ignores a hold that ended before the clock start", () => {
    expect(stageAgeSeconds(CLOCK_START, at(7), [hold(-3, -1)])).toBe(604_800);
  });

  it("returns zero when now is before the clock start", () => {
    expect(stageAgeSeconds(CLOCK_START, at(-1), [])).toBe(0);
  });

  it("never returns less than zero when a hold covers the whole span", () => {
    expect(stageAgeSeconds(CLOCK_START, at(7), [hold(0, null)])).toBe(0);
  });

  it("counts whole seconds only, so a 1.5 second age counts one second", () => {
    const partial = new Date(CLOCK_START.getTime() + 1_500);
    expect(stageAgeSeconds(CLOCK_START, partial, [])).toBe(1);
  });

  it("accepts holds out of time order and leaves their order unchanged", () => {
    const holds = [hold(4, 5), hold(1, 2)];
    expect(stageAgeSeconds(CLOCK_START, at(7), holds)).toBe(432_000);
    expect(holds).toEqual([hold(4, 5), hold(1, 2)]);
  });
});
