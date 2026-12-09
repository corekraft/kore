import { describe, expect, it } from "vitest";
import { HostUpdateReadError } from "./read-error.js";

describe("HostUpdateReadError", () => {
  it("carries the message it was raised with", () => {
    const error = new HostUpdateReadError("Cannot read the history.");

    expect(error.message).toBe("Cannot read the history.");
  });

  it("is an Error that a caller can tell apart from other errors", () => {
    const error = new HostUpdateReadError("x");

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(HostUpdateReadError);
    expect(new Error("x")).not.toBeInstanceOf(HostUpdateReadError);
  });
});
