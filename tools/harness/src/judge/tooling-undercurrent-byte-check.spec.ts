import { describe, expect, it } from "vitest";
import { isTooling } from "./tooling.js";
import { file } from "./tooling.fixtures.js";

describe("isTooling: the Undercurrent byte check folder", () => {
  it.each([
    "tools/undercurrent-byte-check/check.mjs",
    "tools/undercurrent-byte-check/lib/compare.mjs",
  ])(
    "%s is tooling: the folder only reads and compares files in CI",
    (path) => {
      expect(isTooling(file(path))).toBe(true);
    },
  );

  it.each(["apps/web/values.yaml", "tools/kore/src/cli/main.ts"])(
    "%s is product: another behaviour path stays behaviour",
    (path) => {
      expect(isTooling(file(path))).toBe(false);
    },
  );

  it("is product for a sibling folder whose name only starts the same way", () => {
    expect(isTooling(file("tools/undercurrent-byte-checks/check.mjs"))).toBe(
      false,
    );
  });
});
