import { describe, expect, it } from "vitest";
import { LanesError } from "./lanes-error.js";

describe("LanesError", () => {
  it("carries its message, so the command can print the named fix", () => {
    const error = new LanesError("bd list failed: fix it, then rerun.");
    expect(error.message).toBe("bd list failed: fix it, then rerun.");
  });

  it("is an Error that the command can tell apart from any other error", () => {
    const error = new LanesError("named");
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(LanesError);
    expect(new Error("unexpected")).not.toBeInstanceOf(LanesError);
  });
});
