import { describe, expect, it } from "vitest";
import { parseEvent } from "./schema.js";

const stamp = { source: "claude", occurredAt: "2026-12-08T05:00:00.000Z" };

describe("the decision.scheduled event", () => {
  const event = { ...stamp, kind: "decision.scheduled", number: 2241 };

  it("records the issue that the schedule's advisor decided, with no label", () => {
    expect(parseEvent(event, "input").ok).toBe(true);
  });

  it("refuses an event with no issue number, since each issue counts once", () => {
    expect(parseEvent({ ...event, number: undefined }, "input").ok).toBe(false);
  });
});
