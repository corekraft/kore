import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { eventsByIdea } from "./cost-waiting-ideas.js";

// eventsByIdea depends on no other unit: its events are plain data, so nothing is mocked (ADR 0098).

const stamped = (idea: string, kind: string, occurredAt: string) =>
  ({ kind, idea, occurredAt }) as LedgerEvent;

describe("events by idea: each idea's events in ledger order (#2753)", () => {
  it("groups the events an idea names under that idea, in the order the ledger has them", () => {
    const first = stamped("7", "session.launch", "2026-11-18T10:00:00.000Z");
    const other = stamped("8", "session.launch", "2026-11-18T10:01:00.000Z");
    const last = stamped("7", "issue.closed", "2026-11-18T10:02:00.000Z");
    const grouped = eventsByIdea([first, other, last]);
    expect(grouped.get("7")).toEqual([first, last]);
    expect(grouped.get("8")).toEqual([other]);
    expect(grouped.has("9")).toBe(false);
  });

  it("leaves out an event that names no idea, so no idea is undefined", () => {
    const named = stamped("7", "session.launch", "2026-11-18T10:00:00.000Z");
    const unnamed = {
      kind: "pr.linked",
      occurredAt: "2026-11-18T10:01:00.000Z",
    } as LedgerEvent;
    expect([...eventsByIdea([named, unnamed]).keys()]).toEqual(["7"]);
  });
});
