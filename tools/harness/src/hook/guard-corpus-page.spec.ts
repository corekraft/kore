import { describe, expect, it } from "vitest";
import * as pageCorpus from "./guard-corpus-page.js";

const REFUSAL_RULES = [
  "role-page-git",
  "role-page-github",
  "role-page-gated",
  "role-page-only",
  "role-page-file",
  "role-worktree",
];

describe("decision-page corpus data", () => {
  it("exports only the allowed calls and the refused attempts", () => {
    expect(Object.keys(pageCorpus).sort()).toEqual([
      "PAGE_ALLOWED",
      "PAGE_REFUSED",
    ]);
  });

  it("names the decision-page role on every allowed call and every refused attempt", () => {
    const all = [...pageCorpus.PAGE_ALLOWED, ...pageCorpus.PAGE_REFUSED];
    expect(all.filter((c) => c.role !== "decision-page")).toEqual([]);
  });

  it("names a rule on every refused attempt, each one a page rule", () => {
    expect(
      pageCorpus.PAGE_REFUSED.filter((c) => !REFUSAL_RULES.includes(c.rule)),
    ).toEqual([]);
  });

  it("covers every refusal rule the page role can trip", () => {
    const named = new Set(pageCorpus.PAGE_REFUSED.map((c) => c.rule));
    expect(REFUSAL_RULES.filter((rule) => !named.has(rule))).toEqual([]);
  });

  it("keeps the page commands and the reads the role needs as allowed calls", () => {
    const commands = pageCorpus.PAGE_ALLOWED.filter(
      (c) => c.tool === "Bash",
    ).map((c) => c.input);
    for (const read of [
      "decision page check",
      "decision page render",
      "decision page publish",
      "session report",
      "gh issue view",
      "gh pr view",
      "plan active",
    ]) {
      expect(
        commands.some((c) => c.includes(read)),
        read,
      ).toBe(true);
    }
    expect(pageCorpus.PAGE_ALLOWED.map((c) => c.tool)).toEqual(
      expect.arrayContaining(["Read", "Write", "Edit"]),
    );
  });

  it("holds no blank or repeated call, allowed or refused", () => {
    const all = [...pageCorpus.PAGE_ALLOWED, ...pageCorpus.PAGE_REFUSED].map(
      (c) => `${c.tool} ${c.input}`,
    );
    expect(all.filter((c) => c.trim() === "")).toEqual([]);
    expect(new Set(all).size).toBe(all.length);
  });
});
