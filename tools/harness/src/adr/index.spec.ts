import { describe, expect, it, vi } from "vitest";
import * as adr from "./index.js";

const table = vi.hoisted(() => ({ new: {}, supersede: {} }));

vi.mock("./commands.js", () => ({ adrCommands: table }));

describe("the adr domain's public surface", () => {
  it("exports the command table and the ADR lookup by number, and nothing else", () => {
    expect(Object.keys(adr)).toEqual([
      "adrCommands",
      "AdrDuplicateError",
      "AdrNotFoundError",
      "adrPathByNumber",
    ]);
  });

  it("exposes the command table that commands.ts builds", () => {
    expect(adr.adrCommands).toBe(table);
  });
});
