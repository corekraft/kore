import { describe, expect, it } from "vitest";
import { JudgeError } from "../judge/index.js";
import { EvidenceReadError } from "./read-error.js";

describe("EvidenceReadError", () => {
  it("carries the message it was raised with", () => {
    const error = new EvidenceReadError("Cannot read the pull request body.");

    expect(error.message).toBe("Cannot read the pull request body.");
  });

  it("is a JudgeError, so the judge commands report it as a refusal", () => {
    const error = new EvidenceReadError("x");

    expect(error).toBeInstanceOf(JudgeError);
    expect(error).toBeInstanceOf(Error);
  });

  it("is told apart from a JudgeError and from a plain Error", () => {
    expect(new JudgeError("x")).not.toBeInstanceOf(EvidenceReadError);
    expect(new Error("x")).not.toBeInstanceOf(EvidenceReadError);
  });
});
