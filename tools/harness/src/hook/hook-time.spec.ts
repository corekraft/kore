// Records one hook.time event per hook run: the hook's name and the CPU it used. recordEvent is mocked; the ledger is never read.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { recordEvent } from "./ledger-event.js";
import { hookTimeName, recordHookTime } from "./hook-time.js";

vi.mock("./ledger-event.js", () => ({ recordEvent: vi.fn() }));

const deps = {} as CliDeps;
const payload = { session_id: "s1", tool_name: "Bash" };

describe("hook.time name", () => {
  it("names a hook by its name alone when it has no operand", () => {
    expect(hookTimeName("guard", undefined)).toBe("guard");
  });

  it("joins the operand after a colon, the way the feedback hook's mode is read", () => {
    expect(hookTimeName("feedback", "post-edit")).toBe("feedback:post-edit");
  });
});

describe("recording a hook run's CPU", () => {
  beforeEach(() => {
    vi.mocked(recordEvent).mockResolvedValue(undefined);
  });

  it("records the hook.time event with the hook's name and its CPU in milliseconds", async () => {
    await recordHookTime(deps, "guard", undefined, payload, 412.34);
    expect(recordEvent).toHaveBeenCalledWith(
      deps,
      "hook.time",
      payload,
      undefined,
      { hook: "guard", cpuMs: 412.3 },
    );
  });

  it("hands the ledger no call when the host sent no payload, so the event names no session", async () => {
    await recordHookTime(deps, "context", undefined, undefined, 5);
    expect(recordEvent).toHaveBeenCalledWith(deps, "hook.time", {}, undefined, {
      hook: "context",
      cpuMs: 5,
    });
  });

  it("rounds the CPU to a tenth of a millisecond, so the ledger line stays short", async () => {
    await recordHookTime(deps, "feedback", "stop", payload, 0.04);
    expect(recordEvent).toHaveBeenCalledWith(
      deps,
      "hook.time",
      payload,
      undefined,
      { hook: "feedback:stop", cpuMs: 0 },
    );
  });
});
