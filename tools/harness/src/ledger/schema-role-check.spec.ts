import { describe, expect, it } from "vitest";
import { parseEvent } from "./schema.js";

const report = {
  source: "terminal",
  kind: "judge.role-check",
  occurredAt: "2026-12-24T10:00:00.000Z",
  act: "send back",
  wouldRefuse: false,
};

describe("ledger event schema, the report of the role check", () => {
  it.each([
    ["the act and the answer alone", report],
    ["the role that was found", { ...report, roleFound: "product-lead" }],
    ["a cause", { ...report, cause: "no-claude", wouldRefuse: true }],
  ])("accepts %s", (_case, event) => {
    expect(parseEvent(event, "input")).toEqual({ ok: true, event });
  });

  it.each([
    ["act", { ...report, act: "close" }],
    ["act", { ...report, act: undefined }],
    ["cause", { ...report, cause: "EACCES: /proc/1/environ" }],
    ["wouldRefuse", { ...report, wouldRefuse: "no" }],
    ["wouldRefuse", { ...report, wouldRefuse: undefined }],
    ["roleFound", { ...report, roleFound: "judge; rm -rf" }],
  ])("refuses a bad %s", (field, event) => {
    expect(parseEvent(event, "input")).toMatchObject({ ok: false, field });
  });

  it("takes the fields of the report on no other kind", () => {
    const other = { ...report, kind: "session.stop" };

    expect(parseEvent(other, "input")).toMatchObject({ ok: false });
  });
});
