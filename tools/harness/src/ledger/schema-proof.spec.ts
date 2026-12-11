import { describe, expect, it } from "vitest";
import { parseEvent } from "./schema.js";

const base = {
  source: "claude",
  occurredAt: "2026-01-02T03:04:05.000Z",
};

const activation = {
  ...base,
  kind: "flag.activated",
  label: "review-delta@local",
};

describe("ledger event schema measurement proof", () => {
  it("accepts a measurement proof on a flag activation", () => {
    expect(
      parseEvent({ ...activation, proof: "measurement" }, "input").ok,
    ).toBe(true);
  });

  it("refuses any other proof value on a flag activation", () => {
    const result = parseEvent({ ...activation, proof: "live-run" }, "input");
    expect(result.ok).toBe(false);
  });

  it("refuses a measurement proof on an event that is not a flag activation", () => {
    const result = parseEvent(
      { ...base, kind: "outcome", idea: "0001", proof: "measurement" },
      "input",
    );
    expect(result.ok).toBe(false);
  });

  it("keeps the measurement proof on the event it parses", () => {
    const result = parseEvent({ ...activation, proof: "measurement" }, "input");
    expect(result.ok && result.event).toMatchObject({ proof: "measurement" });
  });
});
