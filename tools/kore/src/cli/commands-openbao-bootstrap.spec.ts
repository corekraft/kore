import { describe, expect, test } from "vitest";
import { exitCodeOf, outcomeText } from "./commands-openbao-bootstrap.js";

describe("the openbao-bootstrap exit code", () => {
  test("a pause that did its work ends with 0", () => {
    const outcome = {
      happened: "pause" as const,
      result: "paused" as const,
      message: "",
    };

    expect(exitCodeOf("pause", outcome)).toBe(0);
  });

  test("a close that paused or was not proved ends with 1, and a close that removed the mount with 0", () => {
    const outcome = { happened: "close" as const, message: "" };

    expect(exitCodeOf("close", { ...outcome, result: "paused" })).toBe(1);
    expect(exitCodeOf("close", { ...outcome, result: "not proved" })).toBe(1);
    expect(exitCodeOf("close", { ...outcome, result: "removed" })).toBe(0);
  });
});

describe("the openbao-bootstrap command output", () => {
  test("says on its first line which of pause or close happened, with the message below it", () => {
    const text = outcomeText({
      happened: "pause",
      message: "The account openbao-bootstrap is deleted, and the mount stays.",
    });

    const [first, second] = text.split("\n");
    expect(first).toBe("happened: pause");
    expect(second).toBe(
      "The account openbao-bootstrap is deleted, and the mount stays.",
    );
  });
});
