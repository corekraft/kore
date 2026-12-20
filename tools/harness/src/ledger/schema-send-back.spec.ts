import { describe, expect, it } from "vitest";
import { parseEvent, SCHEMA_VERSION } from "./schema.js";
import { SEND_BACK_CATEGORIES } from "./schema-send-back.js";

const CATEGORY_LIST = SEND_BACK_CATEGORIES.join(", ");

const sendBack = {
  source: "github",
  kind: "send-back",
  occurredAt: "2026-01-02T03:04:05.000Z",
  number: 42,
  label: "too slow @abcdef1",
};

const intent = { ...sendBack, category: "intent-mismatch" };

describe("a stored send-back line with a category this build does not know", () => {
  it("is refused naming the field, so the report counts the line as skipped", () => {
    const stored = {
      ...sendBack,
      schema: SCHEMA_VERSION,
      id: "e1",
      recordedAt: "2026-01-02T03:04:05.000Z",
      category: "wrong-claim",
    };
    expect(parseEvent(stored, "stored")).toEqual({
      ok: false,
      field: "category",
      message: `Invalid event: field "category" must be one of ${CATEGORY_LIST}.`,
    });
  });
});

describe("the send-back category on a ledger event", () => {
  it("lists the ten categories, in the order the judge is told them", () => {
    expect(SEND_BACK_CATEGORIES).toEqual([
      "declaration",
      "pattern-mismatch",
      "failed-check",
      "conflict",
      "missing-proof",
      "rule-break",
      "scope",
      "wrong-statement",
      "intent-mismatch",
      "other",
    ]);
  });

  it("accepts wrong-statement on a send-back event and keeps it as recorded", () => {
    expect(
      parseEvent({ ...sendBack, category: "wrong-statement" }, "input"),
    ).toEqual({
      ok: true,
      event: { ...sendBack, category: "wrong-statement" },
    });
  });

  it("accepts intent-mismatch on a send-back event and keeps it as recorded", () => {
    expect(parseEvent(intent, "input")).toEqual({ ok: true, event: intent });
  });

  it("is accepted on a send-back event when it names a listed category", () => {
    expect(parseEvent({ ...sendBack, category: "conflict" }, "input")).toEqual({
      ok: true,
      event: { ...sendBack, category: "conflict" },
    });
  });

  it("is optional, so a send-back from before categories existed still parses", () => {
    expect(parseEvent(sendBack, "input")).toEqual({
      ok: true,
      event: sendBack,
    });
  });

  it("refuses a category that is not on the list, and names the field", () => {
    const result = parseEvent({ ...sendBack, category: "misc" }, "input");
    expect(result).toEqual({
      ok: false,
      field: "category",
      message: `Invalid event: field "category" must be one of ${CATEGORY_LIST}.`,
    });
  });

  it("names the category missing-proof in the refusal, so a refusal still shows a real category", () => {
    const result = parseEvent({ ...sendBack, category: "misc" }, "input");
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringContaining("missing-proof"),
    });
  });

  it("is refused on any other kind of event", () => {
    const escalation = {
      source: "claude",
      kind: "escalation",
      occurredAt: "2026-01-02T03:04:05.000Z",
      number: 42,
      label: "writer relaunched",
      category: "other",
    };
    expect(parseEvent(escalation, "input")).toEqual({
      ok: false,
      field: "category",
      message:
        'Invalid event: field "category" is only allowed on send-back events.',
    });
  });
});
