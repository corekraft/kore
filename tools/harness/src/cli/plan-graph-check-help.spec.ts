import { describe, expect, it } from "vitest";
import { graphCheckHelp } from "./plan-graph-check-help.js";

describe("plan graph-check help", () => {
  it("documents the draft file's shape and that it is read with no GitHub call", () => {
    expect(graphCheckHelp.flags["from"]).toContain('{"nodes": [...]}');
    expect(graphCheckHelp.flags["from"]).toContain("no GitHub call");
  });

  it("says the shape rule skips open issues labelled spec, and that every other rule still applies to them", () => {
    expect(graphCheckHelp.purpose).toContain("skips open issues labelled spec");
    expect(graphCheckHelp.purpose).toContain("every other rule still applies");
  });

  it("names the feature operand, and that it is left out with --from or --all", () => {
    expect(graphCheckHelp.operand).toContain("parent issue");
    expect(graphCheckHelp.operand).toContain("--from");
    expect(graphCheckHelp.operand).toContain("--all");
  });

  it("says in purpose that --all checks the whole open graph, not one feature", () => {
    expect(graphCheckHelp.purpose).toContain("With --all");
    expect(graphCheckHelp.purpose).toContain("whole open graph");
  });

  it("says a finding fails the check only with --all once graph-check-whole enforces", () => {
    expect(graphCheckHelp.whenNot).toContain(
      "(with --all, only once graph-check-whole enforces)",
    );
  });

  it("documents --all as the whole open graph, report-only in audit and failing only in enforce", () => {
    expect(graphCheckHelp.flags["all"]).toContain("every open issue");
    expect(graphCheckHelp.flags["all"]).toContain("graph-check-whole");
    expect(graphCheckHelp.flags["all"]).toContain("exits 0 whatever it finds");
    expect(graphCheckHelp.flags["all"]).toContain("enforce");
  });

  it("documents --measure as the trial's three numbers for a feature or a label, report-only and never an exit code", () => {
    expect(graphCheckHelp.flags["measure"]).toContain("chain depth");
    expect(graphCheckHelp.flags["measure"]).toContain("parallel items");
    expect(graphCheckHelp.flags["measure"]).toContain("live gates");
    expect(graphCheckHelp.flags["measure"]).toContain("--label");
    expect(graphCheckHelp.flags["measure"]).toContain(
      "never sets the exit code",
    );
  });

  it("documents --baseline as a --measure --json record read back, with the two-of-three gate", () => {
    expect(graphCheckHelp.flags["baseline"]).toContain("--measure --json");
    expect(graphCheckHelp.flags["baseline"]).toContain("two of three");
    expect(graphCheckHelp.flags["baseline"]).toContain("needs --measure");
  });

  it("documents --label as the open issues of one label, read with the issues they are blocked by", () => {
    expect(graphCheckHelp.flags["label"]).toContain("open issues");
    expect(graphCheckHelp.flags["label"]).toContain("blocked by");
    expect(graphCheckHelp.flags["label"]).toContain(
      "cannot be given with a feature",
    );
  });

  it("exits 0 on a clean feature and 1 on a cycle or finding, and is read-only", () => {
    expect(graphCheckHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    expect(graphCheckHelp.effects.kind).toBe("read-only");
  });
});
