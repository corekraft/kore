import { describe, expect, it } from "vitest";
import { heavyRunTail, joinWords, wrapperRefusal } from "./index.js";

describe("the heavy barrel", () => {
  it("gives the words after the separator of a heavy run", () => {
    expect(
      heavyRunTail(["harness", "harness", "heavy-run", "--", "npm", "test"]),
    ).toEqual(["npm", "test"]);
  });

  it("refuses a wrapper, and quotes a word with a space", () => {
    expect(wrapperRefusal(["bash", "-c", "x"])).toMatch(/Instead/);
    expect(joinWords(["echo", "a b"])).toBe("echo 'a b'");
  });
});
