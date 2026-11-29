// hookCommand hands each run's CPU meter to recordHookTime, once per run, including a faulting run, and reads no CPU itself:
// recordHookTime decides whether to measure (#2354). hook-time is mocked.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { stubHelp, testHarness } from "../testing/index.js";
import { hookCommand } from "./io.js";
import { recordHookTime } from "./hook-time.js";

vi.mock("./hook-time.js", () => ({ recordHookTime: vi.fn() }));

const HOOK_JSON = '{"session_id":"s1","tool_name":"Bash"}';

describe("hook run timing", () => {
  beforeEach(() => {
    vi.mocked(recordHookTime).mockResolvedValue(undefined);
  });

  it("hands recordHookTime the hook's name, its operand, the payload and the meter, unread", async () => {
    const h = testHarness();
    h.deps.stdin = () => Promise.resolve(HOOK_JSON);
    const meter = vi.fn(() => 12.5);
    h.deps.cpuMs = meter;
    const command = hookCommand(
      "feedback",
      "feedback",
      () => Promise.resolve({}),
      { operand: "mode", help: stubHelp },
    );
    await command.run({
      json: false,
      options: {},
      operand: "post-edit",
      deps: h.deps,
    });
    expect(recordHookTime).toHaveBeenCalledTimes(1);
    expect(recordHookTime).toHaveBeenCalledWith(
      h.deps,
      "feedback",
      "post-edit",
      { session_id: "s1", tool_name: "Bash" },
      meter,
    );
    expect(meter).not.toHaveBeenCalled();
  });

  it("hands over the meter of a run that faulted, and still returns its fail-open code", async () => {
    const h = testHarness();
    h.deps.stdin = () => Promise.resolve("");
    const meter = () => 3;
    h.deps.cpuMs = meter;
    const command = hookCommand(
      "kb-check",
      "kb-check",
      () => Promise.reject(new Error("broken")),
      { help: stubHelp },
    );
    const code = await command.run({
      json: false,
      options: {},
      deps: h.deps,
    });
    expect(code).toBe(0);
    expect(recordHookTime).toHaveBeenCalledWith(
      h.deps,
      "kb-check",
      undefined,
      undefined,
      meter,
    );
  });

  it("records nothing when the deps measure no CPU, as in a fake", async () => {
    const h = testHarness();
    h.deps.stdin = () => Promise.resolve(HOOK_JSON);
    const command = hookCommand("guard", "guard", () => Promise.resolve({}), {
      help: stubHelp,
    });
    expect(await command.run({ json: false, options: {}, deps: h.deps })).toBe(
      0,
    );
    expect(recordHookTime).not.toHaveBeenCalled();
  });
});
