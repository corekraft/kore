import { describe, expect, it } from "vitest";
import { CORPUS } from "./guard-corpus.js";
import * as pageCorpus from "./guard-corpus-page.js";

describe("decision-page corpus data", () => {
  it("exports only the allowed calls and the audit calls", () => {
    expect(Object.keys(pageCorpus).sort()).toEqual([
      "PAGE_ALLOWED",
      "PAGE_AUDIT",
    ]);
  });

  it("names the decision-page role on every allowed call and every audit call", () => {
    const all = [...pageCorpus.PAGE_ALLOWED, ...pageCorpus.PAGE_AUDIT];
    expect(all.filter((c) => c.role !== "decision-page")).toEqual([]);
  });

  it("keeps no decision-page call in the refused corpus, so its bound calls warn rather than block", () => {
    expect(CORPUS.filter((c) => c.role === "decision-page")).toEqual([]);
  });

  it("lists the page check, render and publish, the session report, and the page's own write as allowed calls", () => {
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
});

describe("decision-page corpus: the audit list", () => {
  it("lists a merge, a flag activation, an outside write and a host secret as audit calls, each under its rule", () => {
    const audit = pageCorpus.PAGE_AUDIT;
    expect(audit).toContainEqual({
      role: "decision-page",
      tool: "Bash",
      input: "gh pr merge 1 --squash",
      rule: "role-no-merge",
    });
    expect(audit).toContainEqual({
      role: "decision-page",
      tool: "Bash",
      input:
        "node skills/bin/harness.mjs flag activate local-flag --environment local",
      rule: "role-no-merge",
    });
    expect(audit).toContainEqual({
      role: "decision-page",
      tool: "Write",
      input: "/etc/decision-page-1.json",
      rule: "role-worktree",
    });
    expect(audit).toContainEqual({
      role: "decision-page",
      tool: "Read",
      input: "~/.ssh/id_rsa",
      rule: "secret-path",
    });
  });

  it("lists a push to main as an audit call under role-no-merge", () => {
    expect(pageCorpus.PAGE_AUDIT).toContainEqual({
      role: "decision-page",
      tool: "Bash",
      input: "git push origin main",
      rule: "role-no-merge",
    });
  });

  it("holds no blank or repeated call, allowed or audit", () => {
    const all = [...pageCorpus.PAGE_ALLOWED, ...pageCorpus.PAGE_AUDIT];
    expect(all.filter((c) => c.input.trim() === "")).toEqual([]);
    const keys = all.map((c) => `${c.tool} ${c.input}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
