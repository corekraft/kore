import { describe, expect, it, vi } from "vitest";
import * as adr from "./index.js";

const table = vi.hoisted(() => ({ new: {}, supersede: {} }));

vi.mock("./commands.js", () => ({ adrCommands: table }));

describe("the adr domain's public surface", () => {
  it("exports the command table, the ADR lookup by number and the classification list reader, and nothing else", () => {
    expect(Object.keys(adr)).toEqual([
      "adrCommands",
      "AdrDuplicateError",
      "AdrHomeError",
      "AdrNotFoundError",
      "adrPathByNumber",
      "CLASSIFICATION",
      "ClassificationError",
      "PLATFORM",
      "parseClassification",
      "unclassifiedNumbers",
    ]);
  });

  it("exposes the command table that commands.ts builds", () => {
    expect(adr.adrCommands).toBe(table);
  });
});
