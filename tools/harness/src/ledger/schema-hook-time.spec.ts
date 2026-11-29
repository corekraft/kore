import { describe, expect, it } from "vitest";
import { KINDS, parseEvent } from "./schema.js";

const sample = {
  source: "claude",
  kind: "hook.time",
  occurredAt: "2026-01-02T03:04:05.000Z",
  session: "s1",
  hook: "feedback:post-edit",
  cpuMs: 148.5,
};

function rejected(input: unknown) {
  const result = parseEvent(input, "input");
  if (result.ok) {
    throw new Error("expected the event to be rejected");
  }
  return result;
}

describe("hook.time event", () => {
  it("is a ledger kind", () => {
    expect(KINDS).toContain("hook.time");
  });

  it("accepts a hook run with its name and CPU milliseconds", () => {
    expect(parseEvent(sample, "input").ok).toBe(true);
  });

  it("needs both the hook's name and its CPU", () => {
    const { hook, ...noName } = sample;
    expect(hook).toBe("feedback:post-edit");
    expect(rejected(noName).field).toBe("hook");
    const { cpuMs, ...noCpu } = sample;
    expect(cpuMs).toBe(148.5);
    expect(rejected(noCpu).field).toBe("cpuMs");
  });

  it.each([
    ["hook", "has a space"],
    ["hook", ""],
    ["cpuMs", -1],
    ["cpuMs", Number.POSITIVE_INFINITY],
    ["cpuMs", "fast"],
  ])("rejects %s of %j", (field, value) => {
    expect(rejected({ ...sample, [field]: value }).field).toBe(field);
  });

  it.each(["hook", "cpuMs"])("refuses %s on any other kind", (field) => {
    const other = { ...sample, kind: "tool.start", tool: "Bash" };
    expect(
      rejected({ ...other, [field]: field === "hook" ? "guard" : 1 }).ok,
    ).toBe(false);
  });
});
