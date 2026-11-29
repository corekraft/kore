import { describe, expect, it } from "vitest";
import { parseEvent } from "./schema.js";

const base = {
  source: "github",
  occurredAt: "2026-01-02T03:04:05Z",
};

describe("ledger event schema for a label removal", () => {
  it("accepts a label and a number on issue.unlabelled", () => {
    const unlabelled = {
      ...base,
      kind: "issue.unlabelled",
      label: "ready-for-agent",
      number: 142,
    };
    expect(parseEvent(unlabelled, "input")).toEqual({
      ok: true,
      event: unlabelled,
    });
  });

  it("requires the label on issue.unlabelled", () => {
    const result = parseEvent(
      { ...base, kind: "issue.unlabelled", number: 1 },
      "input",
    );
    expect(result).toMatchObject({ ok: false, field: "label" });
  });

  it("requires the issue number on issue.unlabelled", () => {
    const result = parseEvent(
      { ...base, kind: "issue.unlabelled", label: "x" },
      "input",
    );
    expect(result).toMatchObject({ ok: false, field: "number" });
  });
});
