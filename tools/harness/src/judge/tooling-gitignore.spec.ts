import { describe, expect, it } from "vitest";
import { isTooling } from "./tooling.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";

describe("isTooling: the root .gitignore", () => {
  it("is tooling when its only change adds the test-results ignore line", () => {
    expect(
      isTooling(
        file(".gitignore", [
          [ctx("skills/bin/harness.mjs.*.tmp"), add("test-results/")],
        ]),
      ),
    ).toBe(true);
  });

  it.each([
    ["adds another ignore line", [add("cosign.key")]],
    ["removes an ignore line", [del("test-results/")]],
    [
      "adds a test output folder under infra",
      [add("infra/observability/config/tests/rendered/")],
    ],
    [
      "adds the test-results line beside another line",
      [add("test-results/"), add("secrets.txt")],
    ],
  ])(
    "is tooling when it %s: an ignore list changes no behaviour",
    (_, lines) => {
      expect(isTooling(file(".gitignore", [lines]))).toBe(true);
    },
  );

  it("is product when a nested .gitignore changes", () => {
    expect(isTooling(file("infra/.gitignore", [[add("cosign.key")]]))).toBe(
      false,
    );
  });
});
