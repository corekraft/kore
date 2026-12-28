import { describe, expect, it } from "vitest";
import { FORMATS } from "./snapshot-formats.js";

describe("the date formats of a snapshot", () => {
  const date = FORMATS["date"]!;
  const dateTime = FORMATS["date-time"]!;

  it("passes a day of the calendar", () => {
    expect(date("2028-02-29")).toBe(true);
  });

  it("refuses a day that the month does not have", () => {
    expect(date("2026-02-29")).toBe(false);
  });

  it("refuses a date in another order", () => {
    expect(date("24-12-2026")).toBe(false);
  });

  it("passes a time with a zone", () => {
    expect(dateTime("2026-12-24T08:00:00Z")).toBe(true);
    expect(dateTime("2026-12-24T08:00:00.5+02:00")).toBe(true);
  });

  it("refuses a time with no zone", () => {
    expect(dateTime("2026-12-24T08:00:00")).toBe(false);
  });

  it("refuses a time on a day that the month does not have", () => {
    expect(dateTime("2026-04-31T08:00:00Z")).toBe(false);
  });
});
