import { describe, expect, it } from "vitest";
import { KINDS, parseEvent } from "./schema.js";

const audited = {
  source: "github",
  kind: "declaration.audited",
  occurredAt: "2026-12-06T10:00:00.000Z",
  label: "none-declared",
};

describe("ledger event schema, declaration.audited", () => {
  it("is a kind the ledger offers", () => {
    expect(KINDS).toContain("declaration.audited");
  });

  it("requires the PR number it audited", () => {
    const result = parseEvent(audited, "input");
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.field).toBe("number");
  });

  it("accepts the PR number with the declaration friction as the label", () => {
    expect(parseEvent({ ...audited, number: 12 }, "input")).toEqual({
      ok: true,
      event: { ...audited, number: 12 },
    });
  });
});
