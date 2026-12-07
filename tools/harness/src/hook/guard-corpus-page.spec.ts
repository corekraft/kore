import { describe, expect, it } from "vitest";
import * as pageCorpus from "./guard-corpus-page.js";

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

  it("permits the page check, render and publish, the session report, and the page's own write", () => {
    const inputs = pageCorpus.PAGE_ALLOWED.map((c) => `${c.tool} ${c.input}`);
    for (const command of [
      "decision page check",
      "decision page render",
      "decision page publish",
      "session report",
    ]) {
      expect(
        inputs.some((i) => i.includes(command)),
        command,
      ).toBe(true);
    }
    expect(inputs).toContain("Write .kore/report/decision-page-1.json");
  });

  it("refuses a merge, an outside write, a host secret and a flag activation under the existing rules", () => {
    const rules = new Set(pageCorpus.PAGE_REFUSED.map((c) => c.rule));
    expect([...rules].sort()).toEqual([
      "role-no-merge",
      "role-worktree",
      "secret-path",
    ]);
  });

  it("holds no blank or repeated call, allowed or refused", () => {
    const all = [...pageCorpus.PAGE_ALLOWED, ...pageCorpus.PAGE_REFUSED].map(
      (c) => `${c.tool} ${c.input}`,
    );
    expect(all.filter((c) => c.trim() === "")).toEqual([]);
    expect(new Set(all).size).toBe(all.length);
  });
});
