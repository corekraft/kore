import { describe, expect, it } from "vitest";
import { ReleaseRefusal } from "./release-refusal.js";

describe("a refusal of the release content proof", () => {
  it("carries the rule and the reason", () => {
    expect(new ReleaseRefusal(7, "no tag")).toMatchObject({
      rule: 7,
      message: "no tag",
    });
  });

  it("is thrown only for a demand that does not hold", () => {
    expect(() => ReleaseRefusal.unless(true, 3, "held")).not.toThrow();
    expect(() => ReleaseRefusal.unless(false, 3, "broke")).toThrow(
      new ReleaseRefusal(3, "broke"),
    );
  });
});
