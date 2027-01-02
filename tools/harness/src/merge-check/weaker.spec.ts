import { describe, expect, it } from "vitest";
import { WeakerCheck } from "./weaker.js";

const CHECK = ".github/workflows/check.yml";

describe("the check reads only workflow files", () => {
  it("passes with the workflow listed alone when nothing changes", async () => {
    const files = new Map([
      [CHECK, "{}"],
      ["docs/index.md", "text"],
    ]);
    const report = await new WeakerCheck({
      paths: async () => [...files.keys()],
      read: async (_side, path) => files.get(path),
    }).run();
    expect(report).toEqual({
      verdict: "passes",
      checked: [CHECK],
      findings: [],
    });
  });
});
