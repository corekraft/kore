import { describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { FAILED, USAGE, fail } from "./decision-post-fail.js";

// fail is the unit: it touches only the context's stderr and its json flag, so both are supplied as plain
// functions and no module is mocked (ADR 0098). The exit codes are constants and so real.

function contextWith(json: boolean) {
  const stderr = vi.fn<(text: string) => void>();
  const context = { json, deps: { stderr } } as unknown as CommandContext;
  return { context, stderr };
}

describe("fail: an expected failure is printed as the command's message", () => {
  it("prints the message on stderr, on its own line, and returns the exit code", () => {
    const { context, stderr } = contextWith(false);

    expect(fail(context, "The brief is incomplete.", USAGE)).toBe(2);

    expect(stderr).toHaveBeenCalledWith("The brief is incomplete.\n");
  });

  it("prints one JSON object with the message first under --json, then the message", () => {
    const { context, stderr } = contextWith(true);

    expect(fail(context, "The ledger cannot be opened.", FAILED)).toBe(1);

    expect(stderr).toHaveBeenCalledWith(
      '{"error":"The ledger cannot be opened."}\nThe ledger cannot be opened.\n',
    );
  });

  it("keeps the exit codes the post command returns: 1 for a failure, 2 for a usage error", () => {
    expect(FAILED).toBe(1);
    expect(USAGE).toBe(2);
  });
});
