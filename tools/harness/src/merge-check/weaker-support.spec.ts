import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { readAs } from "./weaker-support.js";

describe("readAs reports text that is not YAML and rethrows other errors", () => {
  it("gives the parser's message for text that is not YAML", () => {
    expect(readAs(parse, "jobs: [")).toEqual(expect.stringContaining("line 1"));
  });

  it("lets an error that is not a YAML parse error reach the caller", () => {
    const fails = (): unknown => {
      throw new Error("disk is full");
    };
    expect(() => readAs(fails, "jobs: {}")).toThrow("disk is full");
  });
});
