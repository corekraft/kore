// The judgment role's corpus is data: the spec keeps its allowed calls from going blank, repeated or
// unnamed. Its refusals left the corpus with #2676 G1a: the role definition bounds the role now (#2763, option b).

import { describe, expect, it } from "vitest";
import * as judgmentCorpus from "./guard-corpus-judgment.js";

describe("judgment role corpus data", () => {
  it("exports only the allowed calls: no judgment refusal is a corpus case (#2676 G1a)", () => {
    expect(Object.keys(judgmentCorpus).sort()).toEqual(["JUDGMENT_ALLOWED"]);
  });

  it("names the judgment role on every allowed call", () => {
    expect(
      judgmentCorpus.JUDGMENT_ALLOWED.filter((c) => c.role !== "judgment"),
    ).toEqual([]);
  });

  it("keeps the gh, git and harness reads the role needs, and the three read tools", () => {
    const commands = judgmentCorpus.JUDGMENT_ALLOWED.filter(
      (c) => c.tool === "Bash",
    ).map((c) => c.input);
    for (const read of [
      "gh pr view",
      "gh issue view",
      "git log",
      "plan active",
    ]) {
      expect(
        commands.some((c) => c.includes(read)),
        read,
      ).toBe(true);
    }
    expect(judgmentCorpus.JUDGMENT_ALLOWED.map((c) => c.tool)).toEqual(
      expect.arrayContaining(["Read", "Grep", "Glob"]),
    );
  });

  it("holds no blank or repeated allowed call", () => {
    const all = judgmentCorpus.JUDGMENT_ALLOWED.map(
      (c) => `${c.tool} ${c.input}`,
    );
    expect(all.filter((c) => c.trim() === "")).toEqual([]);
    expect(new Set(all).size).toBe(all.length);
  });
});
