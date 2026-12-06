import { describe, expect, it, vi } from "vitest";
import * as barrel from "./index.js";
import * as unit from "./check.js";

vi.mock("./check.js", () => ({
  DESCRIPTIVE_WORDS: 25,
  PARAGRAPH_SENTENCES: 6,
  PROCEDURAL_WORDS: 20,
  checkSte: vi.fn(),
}));

describe("the ste barrel", () => {
  it("exposes the checker and its limits, and no file's internals", () => {
    expect(Object.keys(barrel).sort()).toEqual([
      "DESCRIPTIVE_WORDS",
      "PARAGRAPH_SENTENCES",
      "PROCEDURAL_WORDS",
      "checkSte",
    ]);
    expect(barrel.checkSte).toBe(unit.checkSte);
  });
});
