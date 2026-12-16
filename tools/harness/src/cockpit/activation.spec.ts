import { describe, expect, it } from "vitest";
import { CELL_WORDS } from "./activation.js";

describe("activation cell vocabulary", () => {
  it("serves the five cell words the screen can show", () => {
    expect(CELL_WORDS).toEqual([
      "blank",
      "off",
      "ready",
      "active",
      "not-proven",
    ]);
  });
});
