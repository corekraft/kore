import { describe, expect, it } from "vitest";
import { parseEvent } from "./schema.js";

const base = {
  source: "github",
  occurredAt: "2026-01-02T03:04:05Z",
};

describe("ledger event schema for a readiness", () => {
  it("accepts an issue number on issue.ready", () => {
    const ready = { ...base, kind: "issue.ready", number: 142 };
    expect(parseEvent(ready, "input")).toEqual({ ok: true, event: ready });
  });

  it("requires the issue number on issue.ready", () => {
    const result = parseEvent({ ...base, kind: "issue.ready" }, "input");
    expect(result).toMatchObject({ ok: false, field: "number" });
  });
});
