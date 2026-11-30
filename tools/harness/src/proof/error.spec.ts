import { describe, expect, it } from "vitest";
import { ProofError } from "./error.js";

describe("ProofError", () => {
  it("is an Error that carries the actionable message it was given", () => {
    const error = new ProofError("Pass the head's full SHA, then build again.");

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ProofError);
    expect(error.message).toBe("Pass the head's full SHA, then build again.");
  });
});
