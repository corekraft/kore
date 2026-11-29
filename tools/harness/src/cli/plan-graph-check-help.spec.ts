import { describe, expect, it } from "vitest";
import { graphCheckHelp } from "./plan-graph-check-help.js";

describe("plan graph-check help", () => {
  it("documents the draft file's shape and that it is read with no GitHub call", () => {
    expect(graphCheckHelp.flags["from"]).toContain('{"nodes": [...]}');
    expect(graphCheckHelp.flags["from"]).toContain("no GitHub call");
  });

  it("names the feature operand, and that it is left out with --from", () => {
    expect(graphCheckHelp.operand).toContain("parent issue");
    expect(graphCheckHelp.operand).toContain("--from");
  });

  it("exits 0 on a clean feature and 1 on a cycle or finding, and is read-only", () => {
    expect(graphCheckHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    expect(graphCheckHelp.effects.kind).toBe("read-only");
  });
});
