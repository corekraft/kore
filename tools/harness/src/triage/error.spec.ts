import { describe, expect, it } from "vitest";
import { TriageError } from "./error.js";

describe("a triage failure", () => {
  it("keeps the cause a person has to act on", () => {
    const error = new TriageError("gh issue list failed");

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("gh issue list failed");
  });
});
