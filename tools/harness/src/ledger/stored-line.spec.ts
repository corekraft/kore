import { describe, expect, it, vi } from "vitest";
import { parseEvent, type LedgerEvent } from "./schema.js";
import { parseStoredLine } from "./stored-line.js";

vi.mock("./schema.js");

const stored: LedgerEvent = {
  schema: 1,
  id: "e1",
  source: "claude",
  kind: "tool.start",
  occurredAt: "2026-11-26T03:00:00.000Z",
  recordedAt: "2026-11-26T03:00:01.000Z",
};

describe("parseStoredLine reads one stored line of the ledger", () => {
  it("returns nothing for an empty line, without validating anything", () => {
    expect(parseStoredLine("")).toBeUndefined();
    expect(parseEvent).not.toHaveBeenCalled();
  });

  it("returns nothing for a line that is not JSON, without validating anything", () => {
    expect(parseStoredLine("{not json")).toBeUndefined();
    expect(parseEvent).not.toHaveBeenCalled();
  });

  it("validates the parsed value as a stored event and returns nothing when it fails", () => {
    vi.mocked(parseEvent).mockReturnValue({
      ok: false,
      field: "kind",
      message: "unknown kind",
    });
    expect(parseStoredLine('{"kind":"nope"}')).toBeUndefined();
    expect(parseEvent).toHaveBeenCalledWith({ kind: "nope" }, "stored");
  });

  it("returns the event when the parsed value validates as stored", () => {
    vi.mocked(parseEvent).mockReturnValue({ ok: true, event: stored });
    expect(parseStoredLine(JSON.stringify(stored))).toEqual(stored);
    expect(parseEvent).toHaveBeenCalledWith(stored, "stored");
  });

  it("sends a JSON value that is not an object to validation, and returns nothing when it fails", () => {
    vi.mocked(parseEvent).mockReturnValue({
      ok: false,
      field: "",
      message: "not an event",
    });
    expect(parseStoredLine("42")).toBeUndefined();
    expect(parseEvent).toHaveBeenCalledWith(42, "stored");
  });
});
