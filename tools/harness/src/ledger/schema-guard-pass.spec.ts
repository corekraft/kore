import { describe, expect, it } from "vitest";
import { parseEvent } from "./schema.js";
import { KINDS, LABEL_KINDS, NUMBER_KINDS } from "./schema-kinds.js";

const base = {
  source: "github",
  occurredAt: "2026-01-02T03:04:05.000Z",
};

describe("guard.pass events", () => {
  const pass = { ...base, kind: "guard.pass" };

  it("is a kind that names its rule as a label and its PR or ticket as a number", () => {
    expect(KINDS).toContain("guard.pass");
    expect(LABEL_KINDS).toContain("guard.pass");
    expect(NUMBER_KINDS).toContain("guard.pass");
  });

  it("is accepted with its rule and the PR or ticket it passed for", () => {
    const event = { ...pass, label: "judge-charter-review", number: 42 };
    expect(parseEvent(event, "input").ok).toBe(true);
  });

  it("is refused without the rule it passed", () => {
    expect(parseEvent({ ...pass, number: 42 }, "input").ok).toBe(false);
  });

  it("is refused without the PR or ticket it passed for", () => {
    expect(
      parseEvent({ ...pass, label: "judge-charter-review" }, "input").ok,
    ).toBe(false);
  });
});

describe("guard.audit events with a PR or ticket", () => {
  const audit = { ...base, kind: "guard.audit", label: "factory-budget" };

  it("are accepted with the ticket they warn about", () => {
    expect(parseEvent({ ...audit, number: 3388 }, "input").ok).toBe(true);
  });

  it("are still accepted without a number, as the hook and older judge warnings write them", () => {
    expect(parseEvent({ ...audit, number: undefined }, "input").ok).toBe(true);
  });

  it("are refused with a number that is not a positive integer", () => {
    expect(parseEvent({ ...audit, number: 0 }, "input").ok).toBe(false);
  });
});
