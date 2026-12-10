import { describe, expect, it } from "vitest";
import { KINDS, parseEvent, POLLER_KINDS } from "./schema.js";

const stamp = { source: "claude", occurredAt: "2026-12-09T10:00:00.000Z" };
const call = {
  ...stamp,
  kind: "github.call",
  session: "writer-4410",
  label: "pr checks",
  role: "writer",
};

describe("github.call events", () => {
  it("are a kind a session's hook records, never one only the poller writes", () => {
    expect(KINDS).toContain("github.call");
    expect(POLLER_KINDS).not.toContain("github.call");
  });

  it("record one gh invocation, named by its label and keyed by the session", () => {
    expect(parseEvent(call, "input")).toEqual({ ok: true, event: call });
  });

  it("carry the role that made the call, so a call is counted against it", () => {
    expect(parseEvent(call, "input")).toMatchObject({
      ok: true,
      event: { role: "writer" },
    });
  });

  it("parse without a role, since a session with no launch role still makes calls", () => {
    const { role: _role, ...withoutRole } = call;

    expect(parseEvent(withoutRole, "input")).toEqual({
      ok: true,
      event: withoutRole,
    });
  });

  it("require the label, since the label names what was called", () => {
    const { label: _label, ...withoutLabel } = call;

    expect(parseEvent(withoutLabel, "input")).toMatchObject({
      ok: false,
      field: "label",
    });
  });

  it("refuse a label longer than 100 characters, so the ledger never drops it silently", () => {
    expect(
      parseEvent({ ...call, label: "x".repeat(101) }, "input"),
    ).toMatchObject({ ok: false, field: "label" });
  });
});
