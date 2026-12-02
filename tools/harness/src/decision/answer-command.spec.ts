import { describe, expect, it } from "vitest";
import { ANSWER_COMMAND } from "./answer-command.js";

describe("the decision answer command name", () => {
  it("is the command a sender line names for an answer: decision answer", () => {
    expect(ANSWER_COMMAND).toBe("decision answer");
  });
});
