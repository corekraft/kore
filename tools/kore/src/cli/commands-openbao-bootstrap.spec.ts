import { describe, expect, test } from "vitest";
import { exitCodeOf, outcomeText } from "./commands-openbao-bootstrap.js";

describe("the openbao-bootstrap exit code", () => {
  test("a paused or not proved result ends with a code other than 0, and a removed result with 0", () => {
    const outcome = { happened: "close" as const, message: "" };

    expect(exitCodeOf({ ...outcome, result: "paused" })).not.toBe(0);
    expect(exitCodeOf({ ...outcome, result: "not proved" })).not.toBe(0);
    expect(exitCodeOf({ ...outcome, result: "removed" })).toBe(0);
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
